package repository_test

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"sync"
	"testing"

	"github.com/entaku0818/aso-compass/backend/internal/handler"
	"github.com/entaku0818/aso-compass/backend/internal/model"
	"github.com/entaku0818/aso-compass/backend/internal/repository"
	"github.com/entaku0818/aso-compass/backend/internal/service"
	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Separate schema per test: real migrations and multiple connections are needed
// to exercise uniqueness races and the free-plan app-row lock.
func TestKeywordCreationConflictsAndPreservation(t *testing.T) {
	dsn := os.Getenv("TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("TEST_DATABASE_URL not set")
	}
	ctx := context.Background()
	admin, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer admin.Close()
	schema := "keyword_test_" + strings.ReplaceAll(uuid.NewString(), "-", "")
	if _, err = admin.Exec(ctx, "CREATE SCHEMA "+schema); err != nil {
		t.Fatal(err)
	}
	defer func() {
		if _, e := admin.Exec(ctx, "DROP SCHEMA "+schema+" CASCADE"); e != nil {
			t.Error(e)
		}
	}()
	cfg, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		t.Fatal(err)
	}
	cfg.ConnConfig.RuntimeParams["search_path"] = schema
	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	exec := func(sql string) {
		t.Helper()
		if _, e := pool.Exec(ctx, sql); e != nil {
			t.Fatal(e)
		}
	}
	exec(`CREATE TABLE apps(id varchar(36) PRIMARY KEY); INSERT INTO apps VALUES('app'),('free'),('race'),('free-race');`)
	for _, path := range []string{"../../migrations/002_create_keywords_rankings_reviews.up.sql", "../../migrations/017_keyword_source.up.sql"} {
		b, e := os.ReadFile(path)
		if e != nil {
			t.Fatal(e)
		}
		exec(string(b))
	}
	repo := repository.NewKeywordRepository(pool)
	req := func(app, word, country string) *model.CreateKeywordRequest {
		return &model.CreateKeywordRequest{AppID: app, Keyword: word, Country: country}
	}
	original, err := repo.Create(ctx, req("app", "トランプ", "JP"))
	if err != nil {
		t.Fatal(err)
	}
	if _, err = pool.Exec(ctx, `INSERT INTO ranking_history(id,keyword_id,rank) VALUES('history',$1,7)`, original.ID); err != nil {
		t.Fatal(err)
	}
	if _, err = repo.Create(ctx, req("app", "トランプ", "JP")); !errors.Is(err, model.ErrAlreadyExists) {
		t.Fatalf("duplicate: %v", err)
	}
	if _, err = repo.Create(ctx, req("app", "トランプ", "US")); err != nil {
		t.Fatal(err)
	}
	if _, err = repo.Create(ctx, req("app", "新規", "JP")); err != nil {
		t.Fatal(err)
	}
	h := handler.NewKeywordHandler(service.NewKeywordService(repo), nil, nil, nil)
	router := chi.NewRouter()
	router.Post("/api/apps/{appID}/keywords", h.Create)
	for _, tc := range []struct {
		body   string
		status int
	}{
		{`{"keyword":"トランプ","country":"JP"}`, http.StatusConflict},
		{`{"keyword":"new via HTTP","country":"JP"}`, http.StatusCreated},
	} {
		w := httptest.NewRecorder()
		router.ServeHTTP(w, httptest.NewRequest(http.MethodPost, "/api/apps/app/keywords", strings.NewReader(tc.body)))
		if w.Code != tc.status {
			t.Fatalf("HTTP %d: %s", w.Code, w.Body.String())
		}
	}
	var preserved int
	if err = pool.QueryRow(ctx, `SELECT count(*) FROM keywords k JOIN ranking_history h ON h.keyword_id=k.id WHERE k.id=$1 AND k.created_at=$2 AND h.id='history' AND h.rank=7`, original.ID, original.CreatedAt).Scan(&preserved); err != nil || preserved != 1 {
		t.Fatalf("existing row/history changed: %d %v", preserved, err)
	}
	if _, err = repo.CountAndCreateWithLock(ctx, req("free", "word", "JP"), 2); err != nil {
		t.Fatal(err)
	}
	if _, err = repo.CountAndCreateWithLock(ctx, req("free", "word", "JP"), 2); !errors.Is(err, model.ErrAlreadyExists) {
		t.Fatalf("free duplicate: %v", err)
	}
	if _, err = repo.CountAndCreateWithLock(ctx, req("free", "other", "JP"), 2); err != nil {
		t.Fatal(err)
	}
	if _, err = repo.CountAndCreateWithLock(ctx, req("free", "over limit", "JP"), 2); !errors.Is(err, model.ErrPlanLimitExceeded) {
		t.Fatalf("free limit: %v", err)
	}
	for _, app := range []string{"race", "free-race"} {
		var wg sync.WaitGroup
		results := make(chan error, 8)
		for i := 0; i < 8; i++ {
			wg.Add(1)
			go func() {
				defer wg.Done()
				var e error
				if app == "race" {
					_, e = repo.Create(ctx, req(app, "same", "JP"))
				} else {
					_, e = repo.CountAndCreateWithLock(ctx, req(app, "same", "JP"), 10)
				}
				results <- e
			}()
		}
		wg.Wait()
		close(results)
		success, conflict := 0, 0
		for e := range results {
			if e == nil {
				success++
			} else if errors.Is(e, model.ErrAlreadyExists) {
				conflict++
			} else {
				t.Fatal(e)
			}
		}
		if success != 1 || conflict != 7 {
			t.Fatalf("%s: success=%d conflict=%d", app, success, conflict)
		}
	}
}

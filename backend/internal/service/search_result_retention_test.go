package service

import (
	"context"
	"os"
	"testing"

	"github.com/entaku0818/aso-compass/backend/internal/repository"
	"github.com/jackc/pgx/v5/pgxpool"
)

func TestTrackedKeywordUpdatePrunesWithoutFetches(t *testing.T) {
	dsn := os.Getenv("TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("TEST_DATABASE_URL not set")
	}
	ctx := context.Background()
	cfg, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		t.Fatal(err)
	}
	cfg.MaxConns = 1
	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	_, err = pool.Exec(ctx, `CREATE TEMP TABLE search_results (id text PRIMARY KEY, recorded_at timestamptz NOT NULL);
 CREATE TEMP TABLE tracked_keywords (id text, keyword text, country text, platform text, user_id text, created_at timestamptz);
 INSERT INTO search_results VALUES ('expired',now()-interval '31 days'),('recent',now()-interval '29 days');`)
	if err != nil {
		t.Fatal(err)
	}
	s := &ScraperService{trackedKeywordRepo: repository.NewTrackedKeywordRepository(pool)}
	got, err := s.UpdateTrackedKeywordResults(ctx)
	if err != nil || len(got) != 0 {
		t.Fatalf("results=%v err=%v", got, err)
	}
	var remaining string
	if err := pool.QueryRow(ctx, `SELECT id FROM search_results`).Scan(&remaining); err != nil {
		t.Fatal(err)
	}
	if remaining != "recent" {
		t.Fatalf("unexpected survivor: %s", remaining)
	}
	// A database cleanup failure must surface, not silently report success.
	if _, err := pool.Exec(ctx, `ALTER TABLE search_results RENAME COLUMN recorded_at TO missing`); err != nil {
		t.Fatal(err)
	}
	if _, err := s.UpdateTrackedKeywordResults(ctx); err == nil {
		t.Fatal("retention failure not propagated")
	}
}

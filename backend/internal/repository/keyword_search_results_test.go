package repository

import (
	"context"
	"github.com/jackc/pgx/v5/pgxpool"
	"os"
	"testing"
)

// Uses disposable TEMP tables only; tests both sides of the optional migration.
func TestAppSearchResultsIsolationAndSnapshots(t *testing.T) {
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
	exec := func(sql string) {
		t.Helper()
		if _, err := pool.Exec(ctx, sql); err != nil {
			t.Fatal(err)
		}
	}
	exec(`CREATE TEMP TABLE apps (id text, user_id text, platform text);
 CREATE TEMP TABLE keywords (id text, app_id text, keyword text, country text);
 CREATE TEMP TABLE tracked_keywords (id text, user_id text, keyword text, country text, platform text);
 CREATE TEMP TABLE search_results (id text, tracked_keyword_id text, rank int, app_name text, bundle_id text, developer text, recorded_at timestamptz);
 INSERT INTO apps VALUES ('a','owner','ios'),('d','owner','android');
 INSERT INTO keywords VALUES ('jp','a','word','JP'),('us','a','word','us'),('empty','a','empty','jp'),('android','d','word','jp');
 INSERT INTO tracked_keywords VALUES ('tjp','owner','word','jp','ios'),('tus','owner','word','us','ios'),('td','owner','word','jp','android'),('other','outsider','word','jp','ios');`)
	repo := NewTrackedKeywordRepository(pool)
	for _, id := range []string{"tjp", "tus", "td", "other"} {
		if err := repo.SaveSearchResults(ctx, id, []SearchResult{{Rank: 2, AppName: id + "2"}, {Rank: 1, AppName: id + "1"}}); err != nil {
			t.Fatal(err)
		}
	}
	check := func(user, app string, want map[string]string) {
		t.Helper()
		got, err := repo.ListAppSearchResults(ctx, user, app)
		if err != nil {
			t.Fatal(err)
		}
		if len(got) != len(want) {
			t.Fatalf("got %v want %v", got, want)
		}
		for _, snap := range got {
			expected, ok := want[snap.KeywordID]
			if !ok {
				t.Fatal(snap)
			}
			if expected == "" {
				if len(snap.Results) != 0 {
					t.Fatal(snap)
				}
				continue
			}
			if len(snap.Results) != 2 || snap.Results[0].Rank != 1 || snap.Results[0].AppName != expected {
				t.Fatal(snap)
			}
		}
	}
	check("outsider", "a", map[string]string{})
	check("owner", "a", map[string]string{"jp": "tjp1", "us": "tus1", "empty": ""})
	check("owner", "d", map[string]string{"android": "td1"})
	// A shorter latest day must never carry ranks over from older days.
	exec(`UPDATE search_results SET recorded_at = now()-interval '2 days' WHERE tracked_keyword_id='tjp'; INSERT INTO search_results VALUES ('latest','tjp',1,'latest','','',now()-interval '1 day');`)
	got, err := repo.ListAppSearchResults(ctx, "owner", "a")
	if err != nil {
		t.Fatal(err)
	}
	for _, snap := range got {
		if snap.KeywordID == "jp" && len(snap.Results) != 1 {
			t.Fatal(snap)
		}
	}
	migration, err := os.ReadFile("../../migrations/019_search_result_metadata.up.sql")
	if err != nil {
		t.Fatal(err)
	}
	exec(string(migration))
	if err := repo.SaveSearchResults(ctx, "tjp", []SearchResult{{Rank: 1, AppName: "new", IconURL: "https://example.test/icon.png"}}); err != nil {
		t.Fatal(err)
	}
	got, err = repo.ListAppSearchResults(ctx, "owner", "a")
	if err != nil {
		t.Fatal(err)
	}
	for _, snap := range got {
		if snap.KeywordID == "jp" && (len(snap.Results) != 1 || snap.Results[0].IconURL != "https://example.test/icon.png") {
			t.Fatal(snap)
		}
	}
	if err := repo.SaveSearchResults(ctx, "tjp", nil); err != nil {
		t.Fatal(err)
	}
	got, err = repo.ListAppSearchResults(ctx, "owner", "a")
	if err != nil {
		t.Fatal(err)
	}
	for _, snap := range got {
		if snap.KeywordID == "jp" && len(snap.Results) != 0 {
			t.Fatal("zero observation must not show old results", snap)
		}
	}
}

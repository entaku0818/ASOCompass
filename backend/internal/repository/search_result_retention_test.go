package repository

import (
	"context"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

func TestSearchResultRetentionBoundaryAndBatches(t *testing.T) {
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
	cutoff := time.Date(2026, 12, 1, 0, 0, 0, 0, time.UTC)
	// Temporary tables cannot affect existing application data.
	_, err = pool.Exec(ctx, `CREATE TEMP TABLE search_results (id text PRIMARY KEY, recorded_at timestamptz NOT NULL);
 CREATE TEMP TABLE ranking_history (id text);
 INSERT INTO ranking_history VALUES ('keep');`)
	if err != nil {
		t.Fatal(err)
	}
	_, err = pool.Exec(ctx, `INSERT INTO search_results SELECT 'old-' || i, $1::timestamptz - interval '1 microsecond' FROM generate_series(1,10001) i;
 `, cutoff)
	if err != nil {
		t.Fatal(err)
	}
	_, err = pool.Exec(ctx, `INSERT INTO search_results VALUES ('boundary',$1), ('recent',$1::timestamptz + interval '1 microsecond'), ('future',$1::timestamptz + interval '60 days')`, cutoff)
	if err != nil {
		t.Fatal(err)
	}
	repo := NewTrackedKeywordRepository(pool)
	deleted, err := repo.pruneSearchResultsBefore(ctx, cutoff)
	if err != nil || deleted != 10001 {
		t.Fatalf("deleted=%d err=%v", deleted, err)
	}
	var remaining, history int
	if err := pool.QueryRow(ctx, `SELECT count(*) FROM search_results`).Scan(&remaining); err != nil {
		t.Fatal(err)
	}
	if err := pool.QueryRow(ctx, `SELECT count(*) FROM ranking_history`).Scan(&history); err != nil {
		t.Fatal(err)
	}
	if remaining != 3 || history != 1 {
		t.Fatalf("remaining=%d history=%d", remaining, history)
	}
	deleted, err = repo.pruneSearchResultsBefore(ctx, cutoff)
	if err != nil || deleted != 0 {
		t.Fatalf("second run deleted=%d err=%v", deleted, err)
	}
	cancelled, cancel := context.WithCancel(ctx)
	cancel()
	if _, err := repo.PruneSearchResults(cancelled); err == nil {
		t.Fatal("expected cancellation error")
	}
}

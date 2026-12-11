package repository

import (
	"context"
	"encoding/json"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
)

type TrackedKeyword struct {
	ID        string    `json:"id"`
	Keyword   string    `json:"keyword"`
	Country   string    `json:"country"`
	Platform  string    `json:"platform"`
	UserID    string    `json:"user_id,omitempty"`
	CreatedAt time.Time `json:"created_at"`
}

type SearchResult struct {
	ID               string    `json:"id"`
	TrackedKeywordID string    `json:"tracked_keyword_id"`
	Rank             int       `json:"rank"`
	AppName          string    `json:"app_name"`
	BundleID         string    `json:"bundle_id"`
	Developer        string    `json:"developer"`
	IconURL          string    `json:"icon_url"`
	StoreURL         string    `json:"store_url"`
	RecordedAt       time.Time `json:"recorded_at"`
}

type TrackedKeywordRepository struct {
	pool *pgxpool.Pool
}

func NewTrackedKeywordRepository(pool *pgxpool.Pool) *TrackedKeywordRepository {
	return &TrackedKeywordRepository{pool: pool}
}

func (r *TrackedKeywordRepository) Create(ctx context.Context, userID, keyword, country, platform string) (*TrackedKeyword, error) {
	id := uuid.New().String()
	tk := &TrackedKeyword{
		ID:        id,
		Keyword:   keyword,
		Country:   country,
		Platform:  platform,
		UserID:    userID,
		CreatedAt: time.Now(),
	}

	_, err := r.pool.Exec(ctx,
		`INSERT INTO tracked_keywords (id, keyword, country, platform, user_id, created_at)
		 VALUES ($1, $2, $3, $4, $5, $6)
		 ON CONFLICT (keyword, country, platform, user_id) DO NOTHING`,
		tk.ID, tk.Keyword, tk.Country, tk.Platform, tk.UserID, tk.CreatedAt)
	if err != nil {
		return nil, err
	}

	return tk, nil
}

func (r *TrackedKeywordRepository) GetByKeyword(ctx context.Context, userID, keyword, country, platform string) (*TrackedKeyword, error) {
	tk := &TrackedKeyword{}
	err := r.pool.QueryRow(ctx,
		`SELECT id, keyword, country, platform, user_id, created_at
		 FROM tracked_keywords
		 WHERE keyword = $1 AND country = $2 AND platform = $3 AND user_id = $4`,
		keyword, country, platform, userID).Scan(&tk.ID, &tk.Keyword, &tk.Country, &tk.Platform, &tk.UserID, &tk.CreatedAt)
	if err != nil {
		return nil, err
	}
	return tk, nil
}

func (r *TrackedKeywordRepository) List(ctx context.Context, userID string) ([]*TrackedKeyword, error) {
	rows, err := r.pool.Query(ctx,
		`SELECT id, keyword, country, platform, user_id, created_at
		 FROM tracked_keywords
		 WHERE user_id = $1
		 ORDER BY keyword`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var keywords []*TrackedKeyword
	for rows.Next() {
		tk := &TrackedKeyword{}
		if err := rows.Scan(&tk.ID, &tk.Keyword, &tk.Country, &tk.Platform, &tk.UserID, &tk.CreatedAt); err != nil {
			return nil, err
		}
		keywords = append(keywords, tk)
	}
	return keywords, nil
}

// ListAll returns all tracked keywords without user filtering (for internal use like scraper)
func (r *TrackedKeywordRepository) ListAll(ctx context.Context) ([]*TrackedKeyword, error) {
	rows, err := r.pool.Query(ctx,
		`SELECT id, keyword, country, platform, user_id, created_at
		 FROM tracked_keywords
		 ORDER BY keyword`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var keywords []*TrackedKeyword
	for rows.Next() {
		tk := &TrackedKeyword{}
		if err := rows.Scan(&tk.ID, &tk.Keyword, &tk.Country, &tk.Platform, &tk.UserID, &tk.CreatedAt); err != nil {
			return nil, err
		}
		keywords = append(keywords, tk)
	}
	return keywords, nil
}

func (r *TrackedKeywordRepository) Get(ctx context.Context, userID, id string) (*TrackedKeyword, error) {
	tk := &TrackedKeyword{}
	err := r.pool.QueryRow(ctx,
		`SELECT id, keyword, country, platform, user_id, created_at
		 FROM tracked_keywords
		 WHERE id = $1 AND user_id = $2`,
		id, userID).Scan(&tk.ID, &tk.Keyword, &tk.Country, &tk.Platform, &tk.UserID, &tk.CreatedAt)
	if err != nil {
		return nil, err
	}
	return tk, nil
}

// GetByID returns a tracked keyword without user filtering (for internal use like scraper)
func (r *TrackedKeywordRepository) GetByID(ctx context.Context, id string) (*TrackedKeyword, error) {
	tk := &TrackedKeyword{}
	err := r.pool.QueryRow(ctx,
		`SELECT id, keyword, country, platform, user_id, created_at
		 FROM tracked_keywords
		 WHERE id = $1`,
		id).Scan(&tk.ID, &tk.Keyword, &tk.Country, &tk.Platform, &tk.UserID, &tk.CreatedAt)
	if err != nil {
		return nil, err
	}
	return tk, nil
}

func (r *TrackedKeywordRepository) Delete(ctx context.Context, id string) error {
	_, err := r.pool.Exec(ctx, `DELETE FROM tracked_keywords WHERE id = $1`, id)
	return err
}

// Search Results

func (r *TrackedKeywordRepository) SaveSearchResults(ctx context.Context, trackedKeywordID string, results []SearchResult) error {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	// Delete old results from today
	_, err = tx.Exec(ctx,
		`DELETE FROM search_results
		 WHERE tracked_keyword_id = $1
		 AND recorded_at::date = CURRENT_DATE`,
		trackedKeywordID)
	if err != nil {
		return err
	}

	// Optional metadata migration can be deployed separately; never block the old batch.
	var hasMetadata bool
	if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = 'search_results'::regclass AND attname = 'snapshot_at' AND NOT attisdropped)`).Scan(&hasMetadata); err != nil {
		return err
	}
	recordedAt := time.Now().UTC()
	if hasMetadata {
		if _, err := tx.Exec(ctx, `UPDATE tracked_keywords SET results_fetched_at = $2 WHERE id = $1`, trackedKeywordID, recordedAt); err != nil {
			return err
		}
	}
	// Insert new results
	for _, result := range results {
		id := uuid.New().String()
		if hasMetadata {
			_, err = tx.Exec(ctx, `INSERT INTO search_results (id, tracked_keyword_id, rank, app_name, bundle_id, developer, recorded_at, icon_url, store_url, snapshot_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$7)`, id, trackedKeywordID, result.Rank, result.AppName, result.BundleID, result.Developer, recordedAt, result.IconURL, result.StoreURL)
		} else {
			_, err = tx.Exec(ctx,
				`INSERT INTO search_results (id, tracked_keyword_id, rank, app_name, bundle_id, developer, recorded_at)
			 VALUES ($1, $2, $3, $4, $5, $6, $7)`,
				id, trackedKeywordID, result.Rank, result.AppName, result.BundleID, result.Developer, recordedAt)
		}
		if err != nil {
			return err
		}
	}

	return tx.Commit(ctx)
}

func (r *TrackedKeywordRepository) GetLatestSearchResults(ctx context.Context, trackedKeywordID string) ([]*SearchResult, error) {
	rows, err := r.pool.Query(ctx,
		`SELECT DISTINCT ON (rank) id, tracked_keyword_id, rank, app_name, bundle_id, developer, recorded_at
		 FROM search_results
		 WHERE tracked_keyword_id = $1
		 ORDER BY rank, recorded_at DESC`,
		trackedKeywordID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var results []*SearchResult
	for rows.Next() {
		sr := &SearchResult{}
		if err := rows.Scan(&sr.ID, &sr.TrackedKeywordID, &sr.Rank, &sr.AppName, &sr.BundleID, &sr.Developer, &sr.RecordedAt); err != nil {
			return nil, err
		}
		results = append(results, sr)
	}
	return results, nil
}

// KeywordStats represents aggregated keyword statistics
type KeywordStats struct {
	Keyword       string `json:"keyword"`
	Country       string `json:"country"`
	Platform      string `json:"platform"`
	ResultsCount  int    `json:"results_count"`
	TrackingCount int    `json:"tracking_count"`
}

// ListByCountryAndPlatform returns tracked keywords grouped by keyword with stats
func (r *TrackedKeywordRepository) ListByCountryAndPlatform(ctx context.Context, country, platform string, limit int) ([]*KeywordStats, error) {
	query := `
		SELECT
			keyword,
			country,
			platform,
			COUNT(DISTINCT id) as tracking_count,
			COALESCE(
				(SELECT COUNT(*)
				 FROM search_results sr
				 WHERE sr.tracked_keyword_id = ANY(array_agg(tracked_keywords.id))
				 AND sr.recorded_at >= NOW() - INTERVAL '7 days'),
				0
			) as results_count
		FROM tracked_keywords
		WHERE country = $1 AND platform = $2
		GROUP BY keyword, country, platform
		ORDER BY tracking_count DESC, results_count DESC
		LIMIT $3
	`

	rows, err := r.pool.Query(ctx, query, country, platform, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var stats []*KeywordStats
	for rows.Next() {
		ks := &KeywordStats{}
		if err := rows.Scan(&ks.Keyword, &ks.Country, &ks.Platform, &ks.TrackingCount, &ks.ResultsCount); err != nil {
			return nil, err
		}
		stats = append(stats, ks)
	}
	return stats, nil
}

// KeywordSearchSnapshot is a saved observation, never a live store search.
type KeywordSearchSnapshot struct {
	KeywordID string         `json:"keyword_id"`
	Results   []SearchResult `json:"results"`
}

// ListAppSearchResults reads all observations for one owned app in a single query.
// Optional JSON fields keep reads compatible before the metadata migration is applied.
func (r *TrackedKeywordRepository) ListAppSearchResults(ctx context.Context, userID, appID string) ([]KeywordSearchSnapshot, error) {
	rows, err := r.pool.Query(ctx, `
 SELECT k.id, COALESCE(jsonb_agg(observation.result ORDER BY observation.rank)
 FILTER (WHERE observation.result IS NOT NULL), '[]'::jsonb)
 FROM apps a JOIN keywords k ON k.app_id = a.id
 LEFT JOIN tracked_keywords tk ON tk.user_id = a.user_id AND tk.keyword = k.keyword
 AND lower(tk.country) = lower(k.country) AND tk.platform = a.platform
 LEFT JOIN LATERAL (
   SELECT DISTINCT ON (sr.rank) sr.rank, to_jsonb(sr) AS result
   FROM search_results sr
   WHERE sr.tracked_keyword_id = tk.id AND (
     CASE WHEN to_jsonb(tk)->>'results_fetched_at' IS NOT NULL
     THEN (to_jsonb(sr)->>'snapshot_at')::timestamptz = (to_jsonb(tk)->>'results_fetched_at')::timestamptz
     ELSE sr.recorded_at::date = (SELECT max(latest.recorded_at)::date FROM search_results latest WHERE latest.tracked_keyword_id = tk.id) END
   ) ORDER BY sr.rank, sr.recorded_at DESC
 ) observation ON true
 WHERE a.id = $1 AND a.user_id = $2 GROUP BY k.id`, appID, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	snapshots := make([]KeywordSearchSnapshot, 0)
	for rows.Next() {
		var snapshot KeywordSearchSnapshot
		var raw []byte
		if err := rows.Scan(&snapshot.KeywordID, &raw); err != nil {
			return nil, err
		}
		if err := json.Unmarshal(raw, &snapshot.Results); err != nil {
			return nil, err
		}
		snapshots = append(snapshots, snapshot)
	}
	return snapshots, rows.Err()
}

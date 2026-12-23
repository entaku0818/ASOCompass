package repository

import (
	"context"
	"fmt"
	"time"
)

// SearchResultRetention is a rolling 30 * 24 hours, independent of local dates.
const SearchResultRetention = 30 * 24 * time.Hour

// PruneSearchResults removes expired snapshots across all tracked keywords,
// including keywords that are no longer refreshed. Small committed batches
// bound transaction size; retries safely resume after a partial failure.
func (r *TrackedKeywordRepository) PruneSearchResults(ctx context.Context) (int64, error) {
	return r.pruneSearchResultsBefore(ctx, time.Now().UTC().Add(-SearchResultRetention))
}

func (r *TrackedKeywordRepository) pruneSearchResultsBefore(ctx context.Context, cutoff time.Time) (int64, error) {
	var total int64
	for {
		tag, err := r.pool.Exec(ctx, `DELETE FROM search_results WHERE id IN (
   SELECT id FROM search_results WHERE recorded_at < $1
   ORDER BY recorded_at, id LIMIT 10000
  )`, cutoff)
		if err != nil {
			return total, fmt.Errorf("prune search results after %d deletions: %w", total, err)
		}
		n := tag.RowsAffected()
		total += n
		if n == 0 {
			return total, nil
		}
	}
}

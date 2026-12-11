ALTER TABLE search_results DROP COLUMN IF EXISTS icon_url, DROP COLUMN IF EXISTS store_url, DROP COLUMN IF EXISTS snapshot_at;
ALTER TABLE tracked_keywords DROP COLUMN IF EXISTS results_fetched_at;

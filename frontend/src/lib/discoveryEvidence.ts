export type DiscoveryEvidence = {
  term: string
  country: string
  source: string
  source_url: string
  fetched_at: string
  assessment: 'hot_unverified' | 'asa_popularity'
  popularity: number | null
  period: string
  seed?: string
  target_hypothesis: string
}

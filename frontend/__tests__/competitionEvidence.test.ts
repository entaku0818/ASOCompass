import { analyzeCompetition, titleTokens } from '@/lib/competitionEvidence'
import type { ExplorationApp, KeywordExploration } from '@/lib/api'
function app(name: string, rating_count: unknown, extra = {}): ExplorationApp {
  return { rank: 1, name, rating_count, bundle_id: 'app.test', developer: 'D', description: '', store_url: '', icon_url: '', rating: 4, ...extra } as ExplorationApp
}
function result(results: ExplorationApp[], term = '録音 会議'): KeywordExploration {
  return { term, country: 'jp', source: 'iTunes Search API', source_url: 'https://itunes.apple.com/search?country=jp', fetched_at: '2026-11-30T00:00:00Z', results, suggestions: [], demand: null, growth_rate: null, competition: null }
}
it('uses only ten apps and real finite nonnegative rating counts, retaining genuine zero', () => {
  const data = result([app('会議の録音', 0), app('会議', 100), app('録音', null), app('', NaN), app('A', -1), app('B', undefined), app('C', 10), app('D', 20), app('E', 30), app('F', Infinity), app('ignored', 999999)])
  const evidence = analyzeCompetition(data)
  expect(evidence.sample_size).toBe(10)
  expect(evidence.total_returned).toBe(11)
  expect(evidence.rating_count).toEqual({ observed_count: 5, missing_count: 5, median: 20, min: 0, max: 100 })
  expect(evidence.title_match).toEqual(expect.objectContaining({ matched: 1, unmatched: 8, unknown: 1 }))
  expect(evidence.provenance).toEqual(expect.objectContaining({ country: 'jp', fetched_at: data.fetched_at, request_limit: 50 }))
  expect(evidence).not.toHaveProperty('win_probability')
  expect(evidence).not.toHaveProperty('demand')
})
it('normalizes full width, case, punctuation and deduplicates query tokens without semantic matching', () => {
  expect(titleTokens(' ＡＢＣ・録音 / abc ')).toEqual(['abc', '録音'])
  const evidence = analyzeCompetition(result([app('abc - 録音メモ', 1), app('ＡＢＣ 音声メモ', 3)], 'ＡＢＣ・録音'))
  expect(evidence.title_match).toEqual(expect.objectContaining({ matched: 1, unmatched: 1, unknown: 0 }))
  expect(evidence.title_match.method).toContain('意味的な用途適合の判定ではありません')
  expect(evidence.rating_count.median).toBe(2)
})
it('treats an empty query token set as unknown, not matching everything', () => {
  expect(analyzeCompetition(result([app('Recorder', 1)], '　--- ')).title_match).toEqual(expect.objectContaining({ tokens: [], matched: 0, unmatched: 0, unknown: 1 }))
})
it('distinguishes missing API counts from genuine zero and preserves older API compatibility', () => {
  const evidence = analyzeCompetition(result([app('A', 0, { rating_count_available: false }), app('B', 0, { rating_count_available: true }), app('C', 2)]))
  expect(evidence.rating_count).toEqual({ observed_count: 2, missing_count: 1, median: 1, min: 0, max: 2 })
})
it('never substitutes an initial release date for an update date and rejects zero or malformed dates', () => {
  const evidence = analyzeCompetition(result([
    app('A', 1, { release_date: '2020-01-02T03:04:05Z' }),
    app('B', 3, { release_date: '0001-01-01T00:00:00Z', current_version_release_date: '2026-11-29T03:04:05Z' }),
    app('C', 5, { release_date: 'invalid', current_version_release_date: '' }), app('D', 7, { current_version_release_date: '0' }),
  ]))
  expect(evidence.dates).toEqual({ current_version_release_date: { observed_count: 1, missing_count: 3 }, release_date: { observed_count: 1, missing_count: 3 } })
  expect(evidence.advice[1].verification).toContain('初回公開日を更新日として補完しません')
})
it('leaves empty samples and missing metrics null, without generated advice', () => {
  const evidence = analyzeCompetition(result([]))
  expect(evidence.sample_size).toBe(0)
  expect(evidence.rating_count).toEqual({ observed_count: 0, missing_count: 0, median: null, min: null, max: null })
  expect(evidence.advice).toEqual([])
  expect(analyzeCompetition(result([app('A', null)])).rating_count.median).toBeNull()
})
it('carries the candidate target as a hypothesis and conditions concrete copy on actual app capabilities', () => {
  const data = result([app('会議録音', 5)])
  data.discovery = { term: data.term, country: 'jp', source: 'App Storeサジェスト', source_url: 'https://example.com', fetched_at: data.fetched_at, assessment: 'hot_unverified', popularity: null, period: '単発', target_hypothesis: '会議を振り返る人' }
  const evidence = analyzeCompetition(data)
  expect(evidence.advice[0].target_hypothesis).toBe('会議を振り返る人')
  expect(evidence.advice[0].title_example).toContain('実機能が検索意図と一致する場合')
  expect(evidence.advice[0].screenshot_example).toContain(data.term)
  expect(evidence.guardrails.join('')).toContain('勝てる確率')
  expect(evidence.guardrails.join('')).toContain('同じ国')
})

import '@testing-library/jest-dom'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import KeywordExplorer from '@/components/KeywordExplorer'
import { exploreKeyword, getKeywordIdeas, getKeywordCache, getAppStoreSuggestions, KeywordExploration } from '@/lib/api'

jest.mock('@/lib/api', () => ({ exploreKeyword: jest.fn(), getKeywordIdeas: jest.fn(), getKeywordCache: jest.fn(), getAppStoreSuggestions: jest.fn() }))
const explore = exploreKeyword as jest.MockedFunction<typeof exploreKeyword>
const ideas = getKeywordIdeas as jest.MockedFunction<typeof getKeywordIdeas>
const cache = getKeywordCache as jest.MockedFunction<typeof getKeywordCache>
const response = (term = '家計簿', country = 'jp'): KeywordExploration => ({ term, country, source: 'iTunes Search API', source_url: 'https://itunes.apple.com/search', fetched_at: '2026-11-29T01:00:00Z', demand: null, growth_rate: null, competition: null, results: [{ rank: 1, bundle_id: 'test.app', name: 'Test Budget', developer: 'Developer', description: '支出を記録します', store_url: 'https://apps.apple.com/jp/app/id123', icon_url: '', rating: 4.5, rating_count: 12 }], suggestions: [{ term: '家計簿 簡単' }] })
function submit(term = '家計簿') {
  fireEvent.change(screen.getByLabelText('キーワード'), { target: { value: term } })
  fireEvent.click(screen.getByRole('button', { name: '上位アプリを検索' }))
}
beforeEach(() => { jest.resetAllMocks(); cache.mockResolvedValue([]); (getAppStoreSuggestions as jest.Mock).mockResolvedValue([]) })

it('shows actual context, unavailable values and drills through related terms and apps without registration', async () => {
  explore.mockResolvedValue(response())
  render(<KeywordExplorer />)
  submit()
  expect(await screen.findByText('「家計簿」の検索結果 — 日本')).toBeInTheDocument()
  expect(screen.getByText(/需要の伸び・成長率: 未取得/)).toBeInTheDocument()
  expect(screen.getByText(/市場全体の競合数ではありません/)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Test Budget' }))
  const selectedRow = screen.getByRole('button', { name: 'Test Budget' }).closest('li')!
  expect(within(selectedRow).getByRole('article')).toContainElement(screen.getByText('支出を記録します'))
  expect(screen.getByRole('button', { name: 'Test Budget' })).toHaveAttribute('aria-expanded', 'true')
  fireEvent.click(screen.getByRole('button', { name: '詳細を閉じる' }))
  expect(within(selectedRow).queryByRole('article')).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Test Budget' })).toHaveAttribute('aria-expanded', 'false')
  fireEvent.click(screen.getByRole('button', { name: 'Test Budget' }))
  expect(screen.getByRole('link', { name: 'App Storeで見る' })).toHaveAttribute('href', 'https://apps.apple.com/jp/app/id123')
  fireEvent.click(screen.getByRole('button', { name: 'このアプリ名で関連アプリを探す' }))
  await waitFor(() => expect(explore).toHaveBeenLastCalledWith('Test Budget', 'jp', expect.any(AbortSignal), 'ios'))
  await screen.findByRole('button', { name: '家計簿 簡単' })
  fireEvent.click(screen.getByRole('button', { name: '家計簿 簡単' }))
  await waitFor(() => expect(explore).toHaveBeenLastCalledWith('家計簿 簡単', 'jp', expect.any(AbortSignal), 'ios'))
})

it('discards a late old-country response and clears previously displayed results on edits', async () => {
  let resolveOld!: (value: KeywordExploration) => void
  explore.mockImplementationOnce(() => new Promise(resolve => { resolveOld = resolve }))
  explore.mockResolvedValueOnce(response('budget', 'us'))
  render(<KeywordExplorer />)
  submit()
  fireEvent.change(screen.getByLabelText('国'), { target: { value: 'us' } })
  submit('budget')
  expect(await screen.findByText('「budget」の検索結果 — アメリカ')).toBeInTheDocument()
  await act(async () => resolveOld(response()))
  expect(screen.queryByText('「家計簿」の検索結果 — 日本')).not.toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('キーワード'), { target: { value: 'different' } })
  expect(screen.queryByText('「budget」の検索結果 — アメリカ')).not.toBeInTheDocument()
})

it('shows search failures and genuine empty results distinctly', async () => {
  explore.mockRejectedValueOnce(new Error('検索結果は未取得です'))
  explore.mockResolvedValueOnce({ ...response(), results: [], suggestions: [], suggestions_error: 'upstream' })
  render(<KeywordExplorer />)
  submit()
  expect(await screen.findByRole('alert')).toHaveTextContent('未取得')
  submit()
  expect(await screen.findByText(/該当アプリは見つかりませんでした/)).toBeInTheDocument()
  expect(screen.getByText(/関連ワードは未取得です/)).toBeInTheDocument()
})

it('collects search evidence across countries without calling AI', async () => {
  explore.mockResolvedValueOnce(response()).mockResolvedValueOnce(response('budget', 'us'))
  render(<KeywordExplorer />)
  submit()
  await screen.findByText('「家計簿」の検索結果 — 日本')
  fireEvent.click(screen.getByRole('button', { name: '判断材料に追加' }))
  fireEvent.change(screen.getByLabelText('国'), { target: { value: 'us' } })
  submit('budget')
  await screen.findByText('「budget」の検索結果 — アメリカ')
  fireEvent.click(screen.getByRole('button', { name: '判断材料に追加' }))
  expect(screen.getByText('保存済み 2 / 5検索')).toBeInTheDocument()
  const preview = screen.getByLabelText('判断用レポートのプレビュー（手動コピー可）') as HTMLTextAreaElement
  expect(JSON.parse(preview.value).queries.map((query: { country: string }) => query.country)).toEqual(['jp', 'us'])
  expect(ideas).not.toHaveBeenCalled()
  expect(screen.queryByRole('button', { name: '候補とASO案を提案' })).not.toBeInTheDocument()
})


it('preserves discovery provenance through search and copied evidence', async () => {
  (getAppStoreSuggestions as jest.Mock).mockResolvedValue([{ term: '録音 会議' }])
  explore.mockResolvedValue(response('録音 会議'))
  render(<KeywordExplorer />)
  const discoveryButton = await screen.findByRole('button', { name: '録音 会議をJPで探索' })
  expect(explore).not.toHaveBeenCalled()
  fireEvent.click(discoveryButton)
  await screen.findByText('「録音 会議」の検索結果 — 日本')
  fireEvent.click(screen.getByRole('button', { name: '判断材料に追加' }))
  const report = JSON.parse((screen.getByLabelText('判断用レポートのプレビュー（手動コピー可）') as HTMLTextAreaElement).value)
  expect(report.queries[0].discovery).toEqual(expect.objectContaining({ term: '録音 会議', country: 'jp', assessment: 'hot_unverified', popularity: null }))
  expect(report.queries[0].growth_rate).toBeNull()
  expect(report.queries[0].competition_observations.provenance.country).toBe('jp')
  expect(report.queries[0].competition_observations.sample_size).toBe(1)
  expect(explore).toHaveBeenCalledTimes(1)
  expect(report.queries[0].competition_observations.advice.length).toBeGreaterThan(0)
})

it('isolates Android searches, evidence and late iOS responses on store changes', async () => {
  let resolveIOS!: (value: KeywordExploration) => void
  explore.mockImplementationOnce(() => new Promise(resolve => { resolveIOS = resolve }))
  explore.mockResolvedValueOnce({ ...response('読み上げ'), platform: 'android', source: 'Google Play Web search (public HTML)' })
  render(<KeywordExplorer />)
  submit()
  fireEvent.change(screen.getByLabelText('ストア'), { target: { value: 'android' } })
  submit('読み上げ')
  await screen.findByText('「読み上げ」の検索結果 — 日本')
  expect(explore).toHaveBeenLastCalledWith('読み上げ', 'jp', expect.any(AbortSignal), 'android')
  await act(async () => resolveIOS(response()))
  expect(screen.queryByText('「家計簿」の検索結果 — 日本')).not.toBeInTheDocument()
  expect(screen.queryByText(/実サジェストから発見する候補/)).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: '判断材料に追加' }))
  fireEvent.change(screen.getByLabelText('ストア'), { target: { value: 'ios' } })
  expect(screen.queryByText('「読み上げ」の検索結果 — 日本')).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: '判断用レポートをコピー' })).toBeDisabled()
})

it('saves real Google Play provenance in the copy preview', async () => {
 explore.mockResolvedValue({ ...response('読み上げ'), platform: 'android', source: 'Google Play Web search', source_url: 'https://play.google.com/store/search?q=test&gl=JP' })
 render(<KeywordExplorer />)
 fireEvent.change(screen.getByLabelText('ストア'), { target: { value: 'android' } })
 submit('読み上げ')
 await screen.findByText('「読み上げ」の検索結果 — 日本')
 fireEvent.click(screen.getByRole('button', { name: '判断材料に追加' }))
 const report = screen.getByLabelText('判断用レポートのプレビュー（手動コピー可）') as HTMLTextAreaElement
 expect(JSON.parse(report.value).queries[0]).toEqual(expect.objectContaining({platform:'android',source:'Google Play Web search',asa:expect.objectContaining({status:'not_applicable',popularity:null})}))
})

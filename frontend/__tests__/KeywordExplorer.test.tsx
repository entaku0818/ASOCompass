import '@testing-library/jest-dom'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import KeywordExplorer from '@/components/KeywordExplorer'
import { exploreKeyword, getKeywordIdeas, getKeywordCache, KeywordExploration, KeywordIdeas } from '@/lib/api'

jest.mock('@/lib/api', () => ({ exploreKeyword: jest.fn(), getKeywordIdeas: jest.fn(), getKeywordCache: jest.fn() }))
const explore = exploreKeyword as jest.MockedFunction<typeof exploreKeyword>
const ideas = getKeywordIdeas as jest.MockedFunction<typeof getKeywordIdeas>
const cache = getKeywordCache as jest.MockedFunction<typeof getKeywordCache>
const response = (term = '家計簿', country = 'jp'): KeywordExploration => ({ term, country, source: 'iTunes Search API', source_url: 'https://itunes.apple.com/search', fetched_at: '2026-11-29T01:00:00Z', demand: null, growth_rate: null, competition: null, results: [{ rank: 1, bundle_id: 'test.app', name: 'Test Budget', developer: 'Developer', description: '支出を記録します', store_url: 'https://apps.apple.com/jp/app/id123', icon_url: '', rating: 4.5, rating_count: 12 }], suggestions: [{ term: '家計簿 簡単' }] })
function submit(term = '家計簿') {
  fireEvent.change(screen.getByLabelText('キーワード'), { target: { value: term } })
  fireEvent.click(screen.getByRole('button', { name: '上位アプリを検索' }))
}
beforeEach(() => { jest.resetAllMocks(); cache.mockResolvedValue([]) })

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
  await waitFor(() => expect(explore).toHaveBeenLastCalledWith('Test Budget', 'jp', expect.any(AbortSignal)))
  await screen.findByRole('button', { name: '家計簿 簡単' })
  fireEvent.click(screen.getByRole('button', { name: '家計簿 簡単' }))
  await waitFor(() => expect(explore).toHaveBeenLastCalledWith('家計簿 簡単', 'jp', expect.any(AbortSignal)))
})

it('discards a late old-country response and clears previously displayed results on edits', async () => {
  let resolveOld!: (value: KeywordExploration) => void
  explore.mockImplementationOnce(() => new Promise(resolve => { resolveOld = resolve }))
  explore.mockResolvedValueOnce(response('budget', 'us'))
  render(<KeywordExplorer />)
  submit()
  fireEvent.change(screen.getByLabelText('国・ストア'), { target: { value: 'us' } })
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

it('shows AI unavailability without inventing proposals', async () => {
  ideas.mockRejectedValue(new Error('AI提案は未取得です。現在AI接続を利用できません。'))
  render(<KeywordExplorer />)
  fireEvent.change(screen.getByLabelText('アプリの用途・困りごと'), { target: { value: '支出記録を続けたい' } })
  fireEvent.click(screen.getByRole('button', { name: '候補とASO案を提案' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('AI提案は未取得')
  expect(screen.queryByText('タイトル案')).not.toBeInTheDocument()
})

it('presents hypotheses, concrete copy, reasons, priorities and exact ASA provenance separately', async () => {
  const proposal: KeywordIdeas = { country: 'jp', purpose: '支出記録', candidates: [{ term: '家計簿', reason: '支出を記録する用途と一致する仮説' }], target: '一人暮らし', title: '家計簿ノート', subtitle: '毎日の支出をすぐ記録', keywords: ['家計簿', '支出'], screenshots: ['1枚目: 記録画面と入力の短さ'], priorities: [{ action: 'タイトルを検証', metric: '商品ページ転換率' }], source: 'Claude', fetched_at: '2026-11-29T01:00:00Z' }
  ideas.mockResolvedValue(proposal)
  cache.mockResolvedValue([{ keyword: '家計簿', country: 'jp', genre: '', popularity: 42, fetched_at: '2026-11-28T01:00:00Z' }, { keyword: '別の語', country: 'jp', genre: '', popularity: 99, fetched_at: '2026-11-28T01:00:00Z' }])
  render(<KeywordExplorer />)
  fireEvent.change(screen.getByLabelText('アプリの用途・困りごと'), { target: { value: '支出記録' } })
  fireEvent.click(screen.getByRole('button', { name: '候補とASO案を提案' }))
  expect(await screen.findByText('家計簿ノート')).toBeInTheDocument()
  expect(screen.getByText(/AIによる仮説・文案です/)).toBeInTheDocument()
  expect(screen.getByText(/Apple Search Ads popularity 42/)).toBeInTheDocument()
  expect(screen.queryByText(/popularity 99/)).not.toBeInTheDocument()
  expect(screen.getByText(/確認指標: 商品ページ転換率/)).toBeInTheDocument()
  await act(async () => { fireEvent.change(screen.getByLabelText('国・ストア'), { target: { value: 'us' } }) })
  expect(screen.queryByText('家計簿ノート')).not.toBeInTheDocument()
})

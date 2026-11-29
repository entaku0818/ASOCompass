import '@testing-library/jest-dom'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import KeywordDiscovery from '@/components/KeywordDiscovery'
import { getAppStoreSuggestions, getKeywordCache } from '@/lib/api'

jest.mock('@/lib/api', () => ({ getAppStoreSuggestions: jest.fn(), getKeywordCache: jest.fn() }))
const suggestions = getAppStoreSuggestions as jest.MockedFunction<typeof getAppStoreSuggestions>
const cache = getKeywordCache as jest.MockedFunction<typeof getKeywordCache>
beforeEach(() => { jest.resetAllMocks(); cache.mockResolvedValue([]); suggestions.mockResolvedValue([]) })

it('shows only actual suggestions, labels their uncertainty and passes provenance to exploration', async () => {
  suggestions.mockResolvedValue([{ term: '会議 録音' }, { term: '会議 録音' }])
  const select = jest.fn()
  render(<KeywordDiscovery country="jp" onSelect={select} />)
  const button = await screen.findByRole('button', { name: '会議 録音をJPで探索' })
  expect(screen.getAllByRole('button', { name: '会議 録音をJPで探索' })).toHaveLength(1)
  expect(screen.queryByRole('button', { name: '録音をJPで探索' })).not.toBeInTheDocument()
  fireEvent.click(button)
  expect(select).toHaveBeenCalledWith('会議 録音', expect.objectContaining({ country: 'jp', seed: '録音', assessment: 'hot_unverified', popularity: null, fetched_at: expect.any(String), source_url: expect.stringContaining('country=jp') }))
  expect(screen.getByText(/ASA人気スコアは未取得/)).toBeInTheDocument()
  expect(screen.getByText(/検索回数・需要の伸び・成長率は未取得/)).toBeInTheDocument()
})

it('distinguishes empty results from a failed theme and supports retry', async () => {
  suggestions.mockRejectedValueOnce(new Error('upstream'))
  render(<KeywordDiscovery country="jp" onSelect={jest.fn()} />)
  expect(await screen.findByRole('alert')).toHaveTextContent('1 / 4テーマ')
  expect(screen.getByText(/需要ゼロを意味しません/)).toBeInTheDocument()
  suggestions.mockResolvedValue([{ term: '再取得候補' }])
  fireEvent.click(screen.getByRole('button', { name: '候補を再取得' }))
  expect(await screen.findByRole('button', { name: '再取得候補をJPで探索' })).toBeInTheDocument()
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

it('clears old country immediately and ignores its late response', async () => {
  let resolveOld!: (value: { term: string }[]) => void
  const oldResponse = new Promise<{ term: string }[]>(resolve => { resolveOld = resolve })
  suggestions.mockImplementation((term, country) => country === 'jp' ? oldResponse : Promise.resolve([{ term: 'voice recorder' }]))
  const { rerender } = render(<KeywordDiscovery country="jp" onSelect={jest.fn()} />)
  rerender(<KeywordDiscovery country="us" onSelect={jest.fn()} />)
  expect(await screen.findByRole('button', { name: 'voice recorderをUSで探索' })).toBeInTheDocument()
  await act(async () => { resolveOld([{ term: '旧国の候補' }]) })
  expect(screen.queryByRole('button', { name: '旧国の候補をJPで探索' })).not.toBeInTheDocument()
  expect(screen.getByText(/起点テーマ：record/)).toBeInTheDocument()
})

it('shows source timestamps and stale labels for real scores, rejecting foreign and invalid values', async () => {
  cache.mockResolvedValue([
    { keyword: '録音', country: 'jp', genre: '', popularity: 42, fetched_at: '2020-01-01T00:00:00Z' },
    { keyword: 'foreign', country: 'us', genre: '', popularity: 80, fetched_at: '2020-01-01T00:00:00Z' },
    { keyword: 'invalid', country: 'jp', genre: '', popularity: Number.NaN, fetched_at: '2020-01-01T00:00:00Z' },
  ])
  render(<KeywordDiscovery country="jp" onSelect={jest.fn()} />)
  expect(await screen.findByText(/既存ASA参考スコア 42/)).toBeInTheDocument()
  expect(screen.getByText(/現在の人気は未確認/)).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'foreignをJPで探索' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'invalidをJPで探索' })).not.toBeInTheDocument()
})

it('keeps actual suggestions usable when the ASA source fails', async () => {
  cache.mockRejectedValue(new Error('database unavailable'))
  suggestions.mockResolvedValue([{ term: '実候補' }])
  render(<KeywordDiscovery country="jp" onSelect={jest.fn()} />)
  expect(await screen.findByRole('button', { name: '実候補をJPで探索' })).toBeInTheDocument()
  expect(screen.getByText(/ASAデータ接続エラー/)).toBeInTheDocument()
  await waitFor(() => expect(screen.getByRole('button', { name: '候補を再取得' })).toBeEnabled())
})

it('does not turn empty successful suggestions into generated popular words', async () => {
  render(<KeywordDiscovery country="jp" onSelect={jest.fn()} />)
  expect(await screen.findByText(/表示できる候補がありません/)).toBeInTheDocument()
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: '録音をJPで探索' })).not.toBeInTheDocument()
})

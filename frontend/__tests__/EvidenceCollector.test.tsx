import '@testing-library/jest-dom'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import EvidenceCollector from '@/components/EvidenceCollector'
import { captureASA } from '@/lib/asoEvidence'
import type { KeywordExploration } from '@/lib/api'
const result: KeywordExploration = { term: 'budget', country: 'jp', source: 'iTunes', source_url: 'https://itunes.apple.com/search', fetched_at: '2026-11-29T01:00:00Z', results: [], suggestions: [], demand: null, growth_rate: null, competition: null }
const asa = captureASA(result.term, result.country, [], 'error')
function prepare() {
  fireEvent.click(screen.getByRole('button', { name: '判断材料に追加' }))
  fireEvent.change(screen.getByLabelText('アプリの用途・困りごと'), { target: { value: '支出記録を続けたい' } })
}
const copyButton = () => screen.getByRole('button', { name: '判断用レポートをコピー' })
const preview = () => screen.getByLabelText('判断用レポートのプレビュー（手動コピー可）') as HTMLTextAreaElement
beforeEach(() => { Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined }) })

it('copies the report only after clipboard success and invalidates success after edits/removal', async () => {
  const writeText = jest.fn().mockResolvedValue(undefined)
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
  render(<EvidenceCollector result={result} asa={asa} />)
  expect(copyButton()).toBeDisabled()
  prepare()
  fireEvent.change(screen.getByLabelText('現在のタイトル（任意）'), { target: { value: '現在のタイトル' } })
  fireEvent.click(copyButton())
  await screen.findByText('判断用レポートをコピーしました。')
  expect(writeText).toHaveBeenCalledWith(preview().value)
  expect(JSON.parse(preview().value).queries[0].asa.status).toBe('error')
  expect(JSON.parse(preview().value).app_context.title).toBe('現在のタイトル')
  fireEvent.change(screen.getByLabelText('アプリの用途・困りごと'), { target: { value: '変更した用途' } })
  expect(screen.queryByText('判断用レポートをコピーしました。')).not.toBeInTheDocument()
  fireEvent.click(copyButton())
  await screen.findByText('判断用レポートをコピーしました。')
  fireEvent.click(screen.getByRole('button', { name: 'JP budgetを判断材料から削除' }))
  expect(copyButton()).toBeDisabled()
  expect(screen.queryByText('判断用レポートをコピーしました。')).not.toBeInTheDocument()
})

it.each(['unavailable', 'rejected'])('offers manual-copy preview without false success when clipboard is %s', async state => {
  if (state === 'rejected') Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: jest.fn().mockRejectedValue(new Error('denied')) } })
  render(<EvidenceCollector result={result} asa={asa} />)
  prepare()
  fireEvent.click(copyButton())
  await screen.findByRole('alert')
  expect(screen.queryByText('判断用レポートをコピーしました。')).not.toBeInTheDocument()
  expect(preview()).toHaveAttribute('readonly')
  expect(preview().value).toContain('支出記録を続けたい')
  fireEvent.focus(preview())
  expect(preview().selectionEnd).toBe(preview().value.length)
})

it('does not show stale success after context changes while clipboard is pending', async () => {
  let resolve!: () => void
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => new Promise<void>(done => { resolve = done }) } })
  render(<EvidenceCollector result={result} asa={asa} />)
  prepare()
  fireEvent.click(copyButton())
  fireEvent.change(screen.getByLabelText('アプリの用途・困りごと'), { target: { value: '新しい用途' } })
  resolve()
  await waitFor(() => expect(screen.queryByText('判断用レポートをコピーしました。')).not.toBeInTheDocument())
})

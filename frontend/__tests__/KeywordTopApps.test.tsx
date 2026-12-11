import { fireEvent, render, screen, within } from '@testing-library/react'
import '@testing-library/jest-dom'
import { KeywordTopApps } from '@/components/KeywordTopApps'
import type { SearchResult } from '@/lib/api'
// Synthetic fixtures are isolated tests, never store observations.
const results: SearchResult[] = Array.from({ length: 8 }, (_, i) => ({ id: String(i), tracked_keyword_id: 'tk', rank: i + 1, app_name: `App ${i + 1}`, bundle_id: `app.${i + 1}`, developer: 'Developer', recorded_at: '2026-12-11T12:00:00Z', icon_url: i === 1 ? undefined : 'https://example.test/icon.png' }))
const props = { keyword: '録音', country: 'jp', platform: 'ios' as const, ownBundleId: 'app.3', loading: false, error: false, onRetry: jest.fn() }

test('five icons in recorded order expand every saved result without selecting the row', () => {
  const select = jest.fn()
  render(<div onClick={select}><KeywordTopApps {...props} results={[...results].reverse()} /></div>)
  const toggle = screen.getByRole('button')
  expect(toggle).toHaveAttribute('aria-expanded', 'false')
  expect(Array.from(toggle.querySelectorAll('[title]')).map(node => node.getAttribute('title'))).toEqual(['1位 App 1', '2位 App 2', '3位 App 3（自分のアプリ）', '4位 App 4', '5位 App 5'])
  fireEvent.click(toggle)
  expect(select).not.toHaveBeenCalled()
  expect(toggle).toHaveAttribute('aria-expanded', 'true')
  const list = screen.getByRole('list', { name: '取得済み上位アプリ' })
  expect(within(list).getAllByRole('listitem')).toHaveLength(8)
  expect(within(list).getAllByRole('listitem')[2]).toHaveTextContent('3位 App 3（自分のアプリ）')
  expect(screen.getByText(/JP \/ iOS/)).toBeInTheDocument()
  expect(screen.getByText(/iTunes Search API/)).toBeInTheDocument()
  fireEvent.click(toggle)
  expect(screen.queryByRole('list')).not.toBeInTheDocument()
})
test('missing and failed images retain rank and name', () => {
  const { container } = render(<KeywordTopApps {...props} results={results} />)
  fireEvent.error(container.querySelector('img')!)
  expect(screen.getByRole('button')).toHaveTextContent('1位App 1')
  expect(screen.getByRole('button')).toHaveTextContent('2位App 2')
})
test('loading, retry, empty and Android are distinct', () => {
  const retry = jest.fn()
  const { rerender } = render(<KeywordTopApps {...props} loading />)
  expect(screen.getByRole('status')).toHaveTextContent('読込中')
  rerender(<KeywordTopApps {...props} error onRetry={retry} />)
  fireEvent.click(screen.getByRole('button', { name: '再試行' }))
  expect(retry).toHaveBeenCalledTimes(1)
  rerender(<KeywordTopApps {...props} />)
  expect(screen.getByText(/未取得／保存結果なし/)).toBeInTheDocument()
  rerender(<KeywordTopApps {...props} country="us" platform="android" results={results} />)
  fireEvent.click(screen.getByRole('button'))
  expect(screen.getByText(/US \/ Android/)).toBeInTheDocument()
  expect(screen.getByText(/Google Play公開Web/)).toBeInTheDocument()
})
test('fifty results disclose the cap and missing names retain package IDs', () => {
  const fifty = Array.from({ length: 50 }, (_, i) => ({ ...results[0], id: String(i), rank: i + 1, app_name: '', bundle_id: `package.${i}` }))
  render(<KeywordTopApps {...props} results={fifty} />)
  fireEvent.click(screen.getByRole('button'))
  expect(screen.getByText(/上限到達/)).toBeInTheDocument()
  expect(screen.getAllByRole('listitem')).toHaveLength(50)
  expect(screen.getAllByRole('listitem')[0]).toHaveTextContent('package.0')
})

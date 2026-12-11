import { act, renderHook, waitFor } from '@testing-library/react'
import { useKeywordSearchResults } from '@/hooks/useKeywordSearchResults'
import { getAppKeywordSearchResults } from '@/lib/api'
jest.mock('@/lib/api', () => ({ getAppKeywordSearchResults: jest.fn() }))
const get = getAppKeywordSearchResults as jest.Mock
beforeEach(() => get.mockReset())
test('bulk read retries and ignores another app response', async () => {
  let oldResolve: (value: unknown) => void = () => {}
  get.mockImplementationOnce(() => new Promise(resolve => { oldResolve = resolve }))
  get.mockRejectedValueOnce(new Error('offline'))
  get.mockResolvedValueOnce([{ keyword_id: 'new', results: [] }])
  const { result, rerender } = renderHook(({ appId }) => useKeywordSearchResults(appId), { initialProps: { appId: 'old' } })
  expect(get).toHaveBeenCalledTimes(1)
  rerender({ appId: 'new' })
  await waitFor(() => expect(result.current.error).toBe(true))
  await act(async () => oldResolve([{ keyword_id: 'old', results: [] }]))
  expect(result.current.results).toEqual({})
  act(() => result.current.retry())
  await waitFor(() => expect(result.current.loading).toBe(false))
  expect(result.current.results).toEqual({ new: [] })
  expect(get.mock.calls).toEqual([['old'], ['new'], ['new']])
})

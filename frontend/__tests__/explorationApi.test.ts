import { exploreKeyword } from '@/lib/api'

afterEach(() => jest.restoreAllMocks())
it('sends the requested store and rejects stale iOS-only API results for Android', async () => {
 global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ source: 'iTunes Search API' }) })
 await expect(exploreKeyword('notes', 'jp', undefined, 'android')).rejects.toThrow('指定したストア')
 expect(fetch).toHaveBeenCalledWith(expect.stringContaining('platform=android'), expect.anything())
})
it('accepts Android provenance and keeps legacy iOS default responses compatible', async () => {
 global.fetch = jest.fn().mockResolvedValueOnce({ ok: true, json: async () => ({ platform: 'android' }) }).mockResolvedValueOnce({ ok: true, json: async () => ({ source: 'iTunes Search API' }) })
 await expect(exploreKeyword('notes', 'jp', undefined, 'android')).resolves.toEqual({ platform: 'android' })
 await expect(exploreKeyword('notes', 'jp')).resolves.toEqual({ source: 'iTunes Search API' })
})

it('normalizes real Go scraper app metadata for URL autofill', async () => {
 const { fetchAppInfo } = await import('@/lib/api')
 global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ Name:'Example', BundleID:'com.example.app', StoreURL:'https://play.google.com/store/apps/details?id=com.example.app' }) })
 await expect(fetchAppInfo('com.example.app','android')).resolves.toEqual(expect.objectContaining({name:'Example',bundle_id:'com.example.app',platform:'android'}))
})

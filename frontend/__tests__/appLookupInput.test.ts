import { parseStoreURL } from '@/lib/appLookupInput'
it('recognizes exact store hosts and extracts an ID independently of selected platform', () => {
 expect(parseStoreURL('https://apps.apple.com/jp/app/test/id6443528409?pt=123')).toEqual({id:'6443528409',platform:'ios'})
 expect(parseStoreURL('https://play.google.com/store/apps/details?id=com.spotify.music&hl=ja')).toEqual({id:'com.spotify.music',platform:'android'})
 expect(parseStoreURL('play.google.com/store/apps/details?id=com.example.app')).toEqual({id:'com.example.app',platform:'android'})
})
it('rejects unrelated hosts, credentials and malformed app links', () => {
 for (const value of ['録音','https://apps.apple.com.evil.example/id123','https://play.google.com/store/apps/details?id=bad','http://apps.apple.com/jp/app/id123','https://a@play.google.com/store/apps/details?id=com.example.app']) expect(parseStoreURL(value)).toBeNull()
})

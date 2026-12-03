export function parseStoreURL(raw: string): { id: string; platform: 'ios' | 'android' } | null {
  const text = raw.trim()
  let url: URL
  try { url = new URL(text.includes('://') ? text : `https://${text}`) } catch { return null }
  if (url.protocol !== 'https:' || url.username || url.password) return null
  if (url.hostname === 'apps.apple.com') {
    const match = url.pathname.match(/\/id(\d+)\/?$/)
    if (match) return { id: match[1], platform: 'ios' }
  }
  if (url.hostname === 'play.google.com' && url.pathname === '/store/apps/details') {
    const id = url.searchParams.get('id')
    if (id && /^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_]*)+$/.test(id)) return { id, platform: 'android' }
  }
  return null
}

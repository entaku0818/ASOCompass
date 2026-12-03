'use client'

import { useState, useEffect, useRef } from 'react'
import { CreateAppRequest, fetchAppInfo } from '@/lib/api'
import { parseStoreURL } from '@/lib/appLookupInput'

export default function AddAppModal({
  isOpen,
  onClose,
  onSubmit,
  isSubmitting
}: {
  isOpen: boolean
  onClose: () => void
  onSubmit: (data: CreateAppRequest) => void
  isSubmitting: boolean
}) {
  const [lookupURL, setLookupURL] = useState('')
  const [fetching, setFetching] = useState(false)
  const [lookupError, setLookupError] = useState('')
  const lookupRequest = useRef(0)
  const [resolvedURL, setResolvedURL] = useState('')
  useEffect(() => { lookupRequest.current++; setFetching(false); setLookupError('') }, [isOpen])
  async function lookup() {
    if (fetching || isSubmitting) return
    const parsed = parseStoreURL(lookupURL)
    if (!parsed) { setLookupError('App StoreまたはGoogle PlayのアプリURLを貼り付けてください。'); return }
    const request = ++lookupRequest.current
    setFetching(true); setLookupError('')
    try {
      const info = await fetchAppInfo(parsed.id, parsed.platform)
      if (lookupRequest.current !== request) return
      if (!info.name || !info.bundle_id) throw new Error('missing metadata')
      setResolvedURL(lookupURL.trim()); setName(info.name); setBundleId(info.bundle_id); setPlatform(parsed.platform); setStoreUrl(info.store_url || lookupURL.trim())
    } catch { if (lookupRequest.current === request) setLookupError('情報を取得できませんでした。URLを確認して再試行するか、下の項目を入力してください。') }
    finally { if (lookupRequest.current === request) setFetching(false) }
  }
  const [name, setName] = useState('')
  const [bundleId, setBundleId] = useState('')
  const [platform, setPlatform] = useState<'ios' | 'android'>('ios')
  const [storeUrl, setStoreUrl] = useState('')

  if (!isOpen) return null

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim() || !bundleId.trim() || fetching || (resolvedURL && lookupURL.trim() !== resolvedURL)) return
    onSubmit({
      name: name.trim(),
      bundle_id: bundleId.trim(),
      platform,
      store_url: storeUrl.trim() || undefined
    })
  }

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50" onClick={onClose}>
      <div className="bg-white dark:bg-[#12161e] rounded-lg p-6 max-w-md w-full mx-4" onClick={e => e.stopPropagation()}>
        <div className="flex justify-between items-center mb-4">
          <h3 className="text-lg font-bold">アプリを追加</h3>
          <button onClick={onClose} className="text-gray-400 dark:text-gray-500 hover:text-gray-600 dark:hover:text-gray-400">
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="mb-5 space-y-2">
          <label className="block text-sm" htmlFor="add-app-url">ストアURLから簡単に追加</label>
          <div className="flex gap-2"><input id="add-app-url" autoFocus className="min-w-0 flex-1 rounded-lg border px-3 py-2 dark:bg-gray-800" placeholder="App Store / Google Play のURLを貼り付け" value={lookupURL} disabled={isSubmitting} onChange={event => { lookupRequest.current++; setFetching(false); setLookupError(''); setLookupURL(event.target.value) }} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); void lookup() } }} /><button type="button" className="rounded-lg bg-blue-600 px-3 py-2 text-white disabled:opacity-50" disabled={!lookupURL.trim() || fetching || isSubmitting} onClick={() => void lookup()}>{fetching ? '取得中…' : '情報を取得'}</button></div>
          <p className="text-xs text-gray-500">iOS・Androidを自動判別し、名前とIDを入力します。内容を確認して「追加」を押してください。</p>
          {lookupError && <p role="alert" className="text-sm text-red-600">{lookupError}</p>}
        </div>
        {resolvedURL && lookupURL.trim() !== resolvedURL && <p role="status" className="mb-3 text-sm">URLが変わりました。「情報を取得」で新しいアプリを確認してください。</p>}
        <form onSubmit={handleSubmit} className="space-y-4">
          <fieldset disabled={isSubmitting || fetching} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">アプリ名</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
              placeholder="My App"
              required
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Bundle ID</label>
            <input
              type="text"
              value={bundleId}
              onChange={(e) => setBundleId(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
              placeholder="com.example.myapp"
              required
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">プラットフォーム</label>
            <select
              value={platform}
              onChange={(e) => setPlatform(e.target.value as 'ios' | 'android')}
              className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="ios">iOS</option>
              <option value="android">Android</option>
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">ストアURL (任意)</label>
            <input
              type="url"
              value={storeUrl}
              onChange={(e) => setStoreUrl(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
              placeholder="https://apps.apple.com/..."
            />
          </div>

          <div className="flex justify-end gap-2 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-gray-600 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200"
            >
              キャンセル
            </button>
            <button
              type="submit"
              disabled={isSubmitting || fetching || !name.trim() || !bundleId.trim() || !!(resolvedURL && lookupURL.trim() !== resolvedURL)}
              className="px-4 py-2 bg-blue-600 dark:bg-blue-500 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50"
            >
              {isSubmitting ? '追加中...' : '追加'}
            </button>
          </div>
          </fieldset>
        </form>
      </div>
    </div>
  )
}


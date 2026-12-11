'use client'

import { useId, useState } from 'react'
import type { SearchResult } from '@/lib/api'

type Props = {
  keyword: string
  country: string
  platform: 'ios' | 'android'
  ownBundleId: string
  results?: SearchResult[]
  loading: boolean
  error: boolean
  onRetry: () => void
}

function AppIcon({ result }: { result: SearchResult }) {
  const [failed, setFailed] = useState(false)
  return result.icon_url && !failed ? (
    // Store-provided remote artwork; no app-detail lookup is made for images.
    // eslint-disable-next-line @next/next/no-img-element
    <img src={result.icon_url} alt="" width={32} height={32} loading="lazy" onError={() => setFailed(true)} className="h-8 w-8 shrink-0 rounded-lg object-cover" />
  ) : <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gray-100 text-gray-500 dark:bg-gray-800">{(result.app_name || result.bundle_id || '?').slice(0, 1)}</span>
}

export function KeywordTopApps({ keyword, country, platform, ownBundleId, results = [], loading, error, onRetry }: Props) {
  const [expanded, setExpanded] = useState(false)
  const id = useId()
  const sorted = [...results].sort((a, b) => a.rank - b.rank)
  const source = platform === 'ios' ? 'iTunes Search API' : 'Google Play公開Web'
  const sourceURL = platform === 'ios'
    ? `https://itunes.apple.com/search?${new URLSearchParams({ term: keyword, country: country.toLowerCase(), media: 'software', limit: '50' })}`
    : `https://play.google.com/store/search?${new URLSearchParams({ q: keyword, c: 'apps', gl: country.toUpperCase(), hl: ({ jp: 'ja', us: 'en', gb: 'en', kr: 'ko', cn: 'zh-CN' } as Record<string, string>)[country.toLowerCase()] || country.toLowerCase() })}`
  const name = (result: SearchResult) => result.app_name || result.bundle_id || '名前未取得'
  const own = (result: SearchResult) => !!ownBundleId && result.bundle_id === ownBundleId
  const label = (result: SearchResult) => `${result.rank}位 ${name(result)}${own(result) ? '（自分のアプリ）' : ''}`

  return (
    <div className="mt-2 max-w-full text-xs font-normal text-gray-600 dark:text-gray-400" onClick={event => event.stopPropagation()}>
      {loading ? <p role="status">上位アプリを読込中…</p> : error ? (
        <div role="alert">上位アプリを取得できませんでした。<button type="button" onClick={onRetry} className="min-h-11 px-2 text-blue-600 underline">再試行</button></div>
      ) : sorted.length === 0 ? <p>上位アプリは未取得／保存結果なし</p> : <>
        <button type="button" aria-expanded={expanded} aria-controls={id} aria-label={`「${keyword}」${country.toUpperCase()} ${platform}の取得済み${sorted.length}件${expanded ? 'を閉じる' : 'を表示'}`} onClick={() => setExpanded(value => !value)} className="flex min-h-11 max-w-full flex-wrap items-center gap-2 rounded-lg p-1 text-left hover:bg-gray-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-500 dark:hover:bg-gray-800">
          {sorted.slice(0, 5).map(result => <span key={result.id} title={label(result)} className={`relative flex flex-col items-center ${own(result) ? 'rounded-lg ring-2 ring-blue-500' : ''}`}>
            <AppIcon key={result.icon_url} result={result} />
            <span className="text-[10px]">{result.rank}位{own(result) ? ' 自分' : ''}</span>
            <span className="sr-only">{name(result)}</span>
          </span>)}
          <span className="text-blue-600 dark:text-blue-400">{expanded ? '閉じる' : sorted.length > 5 ? `＋${sorted.length - 5}件` : '一覧'}</span>
        </button>
        {expanded && <div id={id} className="mt-2 rounded-lg border border-gray-200 p-3 dark:border-gray-700">
          <p className="break-words">{keyword} / {country.toUpperCase()} / {platform === 'ios' ? 'iOS' : 'Android'}</p>
          <p><a href={sourceURL} target="_blank" rel="noopener noreferrer" className="underline">{source}</a>の取得順（実機自然順位は未確認）</p>
          <p>保存済み{sorted.length}件・取得上限50件{sorted.length >= 50 ? '（上限到達）' : ''}。ストア全件ではありません。</p>
          <p>取得: {new Date(sorted[0].recorded_at).toLocaleString('ja-JP')}</p>
          <ol aria-label="取得済み上位アプリ" className="mt-2 max-h-72 space-y-2 overflow-y-auto overscroll-contain">
            {sorted.map(result => <li key={result.id} className="flex min-h-11 items-center gap-2 break-words">
              <AppIcon key={result.icon_url} result={result} />
              <span className="min-w-0 flex-1 break-all">{label(result)}<span className="block text-gray-500">{result.developer || '開発者未取得'}</span></span>
            </li>)}
          </ol>
        </div>}
      </>}
    </div>
  )
}

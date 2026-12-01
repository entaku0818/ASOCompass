'use client'

import { useEffect, useRef, useState } from 'react'
import { exploreKeyword, ExplorationApp, KeywordExploration, getKeywordCache, CachedKeyword } from '@/lib/api'
import CompetitionEvidence from '@/components/CompetitionEvidence'
import KeywordDiscovery from '@/components/KeywordDiscovery'
import type { DiscoveryEvidence } from '@/lib/discoveryEvidence'
import EvidenceCollector from '@/components/EvidenceCollector'
import { captureASA } from '@/lib/asoEvidence'

const COUNTRIES = [ ['jp', '日本'], ['us', 'アメリカ'], ['gb', 'イギリス'], ['de', 'ドイツ'], ['fr', 'フランス'], ['cn', '中国'], ['kr', '韓国'] ]
const field = 'w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-gray-900 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100'
const button = 'rounded-lg bg-blue-600 px-4 py-2 font-medium text-white hover:bg-blue-700 disabled:opacity-50'
const panel = 'rounded-xl border border-gray-200 bg-white p-5 dark:border-gray-700 dark:bg-[#12161e]'
const countryName = (code: string) => COUNTRIES.find(([value]) => value === code)?.[1] || code
const timestamp = (value: string) => new Date(value).toLocaleString('ja-JP')
const safeURL = (value: string) => /^https:\/\//i.test(value) ? value : undefined

export default function KeywordExplorer() {
  const [platform, setPlatform] = useState<'ios' | 'android'>('ios')
  const [term, setTerm] = useState('')
  const [country, setCountry] = useState('jp')
  const [result, setResult] = useState<KeywordExploration | null>(null)
  const [selectedApp, setSelectedApp] = useState<ExplorationApp | null>(null)
  const [searching, setSearching] = useState(false)
  const [error, setError] = useState('')
  const [cachedKeywords, setCachedKeywords] = useState<CachedKeyword[]>([])
  const [cacheStatus, setCacheStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const searchRequest = useRef<AbortController | null>(null)

  useEffect(() => {
    let active = true
    setCachedKeywords([]); setCacheStatus('loading')
    if (platform === 'android') { setCacheStatus('ready'); return () => { active = false } }
    getKeywordCache(country).then(data => {
      if (active) { setCachedKeywords(data); setCacheStatus('ready') }
    }).catch(() => { if (active) setCacheStatus('error') })
    return () => { active = false }
  }, [country, platform])

  function popularityEvidence(keyword: string) {
    return cachedKeywords.find(entry => entry.country === country && entry.keyword.trim().toLocaleLowerCase() === keyword.trim().toLocaleLowerCase())
  }
  function renderPopularity(keyword: string) {
    if (platform === 'android') return <p className="mt-1 text-xs text-gray-500">Google Playの検索需要・人気度・成長率: 未取得。ASAはiOS向けのため適用しません。</p>
    const match = popularityEvidence(keyword)
    return match ? <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">需要の参考: Apple Search Ads popularity {match.popularity} / 出典: 既存ASAキャッシュ / 更新時刻: {timestamp(match.fetched_at)}（検索回数・成長率ではありません）</p> : <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">需要の参考（ASA人気スコア）: 未取得{cacheStatus === 'loading' ? '（照会中）' : cacheStatus === 'error' ? '（データ接続を利用できません）' : '（一致する保存データなし）'}</p>
  }

  useEffect(() => () => { searchRequest.current?.abort() }, [])
  useEffect(() => {
    if (result?.discovery) document.getElementById('keyword-results')?.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
  }, [result])

  function resetSearch() {
    searchRequest.current?.abort()
    searchRequest.current = null
    setResult(null); setSelectedApp(null); setError(''); setSearching(false)
  }
  async function search(value: string, searchCountry = country, discovery?: DiscoveryEvidence) {
    const query = value.trim()
    if (!query) return
    resetSearch()
    setTerm(query)
    const controller = new AbortController()
    searchRequest.current = controller
    setSearching(true)
    try {
      const data = await exploreKeyword(query, searchCountry, controller.signal, platform)
      if (searchRequest.current === controller && !controller.signal.aborted) setResult({ ...data, discovery })
    } catch (err) {
      if (searchRequest.current === controller && !controller.signal.aborted) setError(err instanceof Error ? err.message : '検索結果は未取得です。再試行してください。')
    } finally {
      if (searchRequest.current === controller) setSearching(false)
    }
  }

  return (
    <div className="space-y-6 text-gray-900 dark:text-gray-100">
      <section className={panel}>
        <h2 className="text-xl font-semibold">狙い目を探す</h2>
        <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">監視登録・アカウント登録なしで使えます。国を選び、検索結果や関連ワードから市場を調べましょう。</p>
        <form className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-end" onSubmit={event => { event.preventDefault(); void search(term) }}>
          <label className="flex-1 text-sm">キーワード
            <input className={`${field} mt-1`} value={term} maxLength={100} placeholder="例: 家計簿、sleep tracker" onChange={event => { resetSearch(); setTerm(event.target.value) }} />
          </label>
          <label className="text-sm">ストア
            <select aria-label="ストア" className={`${field} mt-1`} value={platform} onChange={event => { resetSearch(); setPlatform(event.target.value as 'ios' | 'android') }}>
              <option value="ios">App Store（iOS）</option><option value="android">Google Play（Android）</option>
            </select>
          </label>
          <label className="text-sm">国
            <select className={`${field} mt-1`} value={country} onChange={event => { resetSearch(); setCountry(event.target.value) }}>
              {COUNTRIES.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
            </select>
          </label>
          <button className={button} disabled={!term.trim() || searching}>{searching ? '検索中…' : '上位アプリを検索'}</button>
        </form>
        <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">{platform === 'android' ? 'Google Play公開Web検索の取得順です。実機の広告を除く自然順位とは異なる場合があります。公開ページの変更や取得制約により取得できない場合があります。上位最大10件の詳細だけを取得します。' : 'App Store（iOS）を対象に、iTunes Search APIの取得順を表示します。端末のApp Store検索順位と一致する保証はありません。'}</p>
      </section>
      {platform === 'ios' && <KeywordDiscovery country={country} onSelect={(keyword, evidence) => { void search(keyword, country, evidence) }} />}
      {searching && <p role="status">検索結果を取得中です…</p>}
      {error && <p role="alert" className="text-red-600 dark:text-red-400">{error}</p>}
      {result && <section className={panel}>
        <h2 id="keyword-results" className="text-lg font-semibold">「{result.term}」の検索結果 — {countryName(result.country)}</h2>
        <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">出典: <a href={safeURL(result.source_url)} target="_blank" rel="noreferrer" className="underline">{result.source}</a> / 取得時刻: {timestamp(result.fetched_at)} / 取得件数: {result.results.length}件（市場全体の競合数ではありません）</p>
        <div className="my-4 rounded-lg bg-gray-50 p-3 text-sm dark:bg-gray-800">
          需要: 未取得 / 需要の伸び・成長率: 未取得 / 競合指標: 未取得
          <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">単発の検索結果から需要や伸びを推定していません。競合の観測根拠として、下記に取得順・アプリ名・評価数を表示します。難易度スコアは未取得です。</p>
        </div>
        {result.discovery && <p className="mt-2 text-sm">発見元: {result.discovery.source} / {result.discovery.assessment === 'hot_unverified' ? 'ホット未検証' : 'ASA人気度の参考値'}。発見時の根拠は判断材料への追加・コピーにも含まれます。</p>}
        {renderPopularity(result.term)}
        <CompetitionEvidence result={result} />
        <h3 className="mt-4 font-medium">関連ワード</h3>
        {result.suggestions_error ? <p className="mt-2 text-sm" role="status">関連ワードは未取得です。検索結果は利用できます。</p> : result.suggestions.length === 0 ? <p className="mt-2 text-sm text-gray-500">関連ワードは見つかりませんでした。</p> : <div className="mt-2 flex flex-wrap gap-2">{result.suggestions.map(suggestion => <button key={suggestion.term} className="rounded-full bg-blue-50 px-3 py-1.5 text-sm text-blue-700 dark:bg-blue-900/30 dark:text-blue-300" onClick={() => void search(suggestion.term, result.country)}>{suggestion.term}</button>)}</div>}
        <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">関連ワードの出典: {platform === 'android' ? 'Google Playサジェスト' : 'App Storeサジェスト'}。表示順は検索需要の順位ではありません。</p>
        {result.results.length === 0 ? <p className="mt-5" role="status">該当アプリは見つかりませんでした。別のキーワードで検索してください。</p> : <ol className="mt-5 divide-y divide-gray-200 dark:divide-gray-700">{result.results.map(app => <li key={app.bundle_id} className="flex items-start gap-3 py-4">
          <span className="w-9 shrink-0 pt-1 text-lg font-bold text-blue-600">{app.rank}</span>
          <div className="min-w-0 flex-1"><button className="text-left font-semibold text-blue-700 underline dark:text-blue-300" aria-expanded={selectedApp?.bundle_id === app.bundle_id} onClick={() => setSelectedApp(selectedApp?.bundle_id === app.bundle_id ? null : app)}>{app.name}</button><p className="mt-1 break-words text-sm text-gray-500 dark:text-gray-400">{app.developer}</p><p className="mt-1 text-xs text-gray-500 dark:text-gray-400">評価 {app.rating_count_available === false ? '未取得' : `${app.rating_count > 0 ? app.rating.toFixed(1) : '星評価なし'} / 評価数 ${app.rating_count.toLocaleString()}`}</p>
        {selectedApp?.bundle_id === app.bundle_id && <article className="mt-4 rounded-lg border border-blue-200 p-4 dark:border-blue-800">
          <h3 className="font-semibold">{selectedApp.name}</h3>
          <p className="mt-2 max-h-64 overflow-y-auto whitespace-pre-wrap break-words text-sm">{selectedApp.description || '説明文は未取得です。'}</p>
          <p className="mt-2 break-all text-xs text-gray-500">{selectedApp.bundle_id}</p>
          <div className="mt-4 flex flex-wrap gap-4">{safeURL(selectedApp.store_url) && <a className="text-blue-600 underline dark:text-blue-300" href={safeURL(selectedApp.store_url)} target="_blank" rel="noreferrer">{platform === 'android' ? 'Google Playで見る' : 'App Storeで見る'}</a>}<button className="text-blue-600 underline dark:text-blue-300" onClick={() => void search(selectedApp.name, result.country)}>このアプリ名で関連アプリを探す</button><button className="text-sm text-gray-500 underline" onClick={() => setSelectedApp(null)}>詳細を閉じる</button></div>
        </article>}
          </div>
        </li>)}</ol>}
      </section>}
      <EvidenceCollector key={platform} result={result} asa={result ? captureASA(result.term, result.country, cachedKeywords, cacheStatus) : null} />
    </div>
  )
}

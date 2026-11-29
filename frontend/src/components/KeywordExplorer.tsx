'use client'

import { useEffect, useRef, useState } from 'react'
import { exploreKeyword, getKeywordIdeas, ExplorationApp, KeywordExploration, KeywordIdeas, getKeywordCache, CachedKeyword } from '@/lib/api'

const COUNTRIES = [ ['jp', '日本'], ['us', 'アメリカ'], ['gb', 'イギリス'], ['de', 'ドイツ'], ['fr', 'フランス'], ['cn', '中国'], ['kr', '韓国'] ]
const field = 'w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-gray-900 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100'
const button = 'rounded-lg bg-blue-600 px-4 py-2 font-medium text-white hover:bg-blue-700 disabled:opacity-50'
const panel = 'rounded-xl border border-gray-200 bg-white p-5 dark:border-gray-700 dark:bg-[#12161e]'
const countryName = (code: string) => COUNTRIES.find(([value]) => value === code)?.[1] || code
const timestamp = (value: string) => new Date(value).toLocaleString('ja-JP')
const safeURL = (value: string) => /^https:\/\//i.test(value) ? value : undefined

export default function KeywordExplorer() {
  const [term, setTerm] = useState('')
  const [country, setCountry] = useState('jp')
  const [result, setResult] = useState<KeywordExploration | null>(null)
  const [selectedApp, setSelectedApp] = useState<ExplorationApp | null>(null)
  const [searching, setSearching] = useState(false)
  const [error, setError] = useState('')
  const [purpose, setPurpose] = useState('')
  const [ideas, setIdeas] = useState<KeywordIdeas | null>(null)
  const [generating, setGenerating] = useState(false)
  const [ideasError, setIdeasError] = useState('')
  const [cachedKeywords, setCachedKeywords] = useState<CachedKeyword[]>([])
  const [cacheStatus, setCacheStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const searchRequest = useRef<AbortController | null>(null)
  const ideasRequest = useRef<AbortController | null>(null)

  useEffect(() => {
    let active = true
    setCachedKeywords([]); setCacheStatus('loading')
    getKeywordCache(country).then(data => {
      if (active) { setCachedKeywords(data); setCacheStatus('ready') }
    }).catch(() => { if (active) setCacheStatus('error') })
    return () => { active = false }
  }, [country])

  function popularityEvidence(keyword: string) {
    return cachedKeywords.find(entry => entry.country === country && entry.keyword.trim().toLocaleLowerCase() === keyword.trim().toLocaleLowerCase())
  }
  function renderPopularity(keyword: string) {
    const match = popularityEvidence(keyword)
    return match ? <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">需要の参考: Apple Search Ads popularity {match.popularity} / 出典: 既存ASAキャッシュ / 更新時刻: {timestamp(match.fetched_at)}（検索回数・成長率ではありません）</p> : <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">需要の参考（ASA人気スコア）: 未取得{cacheStatus === 'loading' ? '（照会中）' : cacheStatus === 'error' ? '（データ接続を利用できません）' : '（一致する保存データなし）'}</p>
  }

  useEffect(() => () => { searchRequest.current?.abort(); ideasRequest.current?.abort() }, [])

  function resetSearch() {
    searchRequest.current?.abort()
    searchRequest.current = null
    setResult(null); setSelectedApp(null); setError(''); setSearching(false)
  }
  function resetIdeas() {
    ideasRequest.current?.abort()
    ideasRequest.current = null
    setIdeas(null); setIdeasError(''); setGenerating(false)
  }
  async function search(value: string, searchCountry = country) {
    const query = value.trim()
    if (!query) return
    resetSearch()
    setTerm(query)
    const controller = new AbortController()
    searchRequest.current = controller
    setSearching(true)
    try {
      const data = await exploreKeyword(query, searchCountry, controller.signal)
      if (searchRequest.current === controller && !controller.signal.aborted) setResult(data)
    } catch (err) {
      if (searchRequest.current === controller && !controller.signal.aborted) setError(err instanceof Error ? err.message : '検索結果は未取得です。再試行してください。')
    } finally {
      if (searchRequest.current === controller) setSearching(false)
    }
  }
  async function generateIdeas() {
    if (!purpose.trim()) return
    resetIdeas()
    const controller = new AbortController()
    ideasRequest.current = controller
    setGenerating(true)
    try {
      const data = await getKeywordIdeas(purpose.trim(), country, controller.signal)
      if (ideasRequest.current === controller && !controller.signal.aborted) setIdeas(data)
    } catch (err) {
      if (ideasRequest.current === controller && !controller.signal.aborted) setIdeasError(err instanceof Error ? err.message : 'AI提案は未取得です。再試行してください。')
    } finally {
      if (ideasRequest.current === controller) setGenerating(false)
    }
  }

  return (
    <div className="space-y-6 text-gray-900 dark:text-gray-100">
      <section className={panel}>
        <h2 className="text-xl font-semibold">キーワードから上位アプリを探索</h2>
        <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">監視登録・アカウント登録なしで使えます。国を選び、検索結果や関連ワードから市場を調べましょう。</p>
        <form className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-end" onSubmit={event => { event.preventDefault(); void search(term) }}>
          <label className="flex-1 text-sm">キーワード
            <input className={`${field} mt-1`} value={term} maxLength={100} placeholder="例: 家計簿、sleep tracker" onChange={event => { resetSearch(); setTerm(event.target.value) }} />
          </label>
          <label className="text-sm">国・ストア
            <select className={`${field} mt-1`} value={country} onChange={event => { resetSearch(); resetIdeas(); setCountry(event.target.value) }}>
              {COUNTRIES.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
            </select>
          </label>
          <button className={button} disabled={!term.trim() || searching}>{searching ? '検索中…' : '上位アプリを検索'}</button>
        </form>
        <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">App Store（iOS）を対象に、iTunes Search APIの取得順を表示します。端末のApp Store検索順位と一致する保証はありません。</p>
      </section>
      {searching && <p role="status">検索結果を取得中です…</p>}
      {error && <p role="alert" className="text-red-600 dark:text-red-400">{error}</p>}
      {result && <section className={panel}>
        <h2 className="text-lg font-semibold">「{result.term}」の検索結果 — {countryName(result.country)}</h2>
        <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">出典: <a href={safeURL(result.source_url)} target="_blank" rel="noreferrer" className="underline">{result.source}</a> / 取得時刻: {timestamp(result.fetched_at)} / 取得件数: {result.results.length}件（市場全体の競合数ではありません）</p>
        <div className="my-4 rounded-lg bg-gray-50 p-3 text-sm dark:bg-gray-800">
          需要: 未取得 / 需要の伸び・成長率: 未取得 / 競合指標: 未取得
          <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">単発の検索結果から需要や伸びを推定していません。競合の観測根拠として、下記に取得順・アプリ名・評価数を表示します。難易度スコアは未取得です。</p>
        </div>
        {renderPopularity(result.term)}
        <h3 className="mt-4 font-medium">関連ワード</h3>
        {result.suggestions_error ? <p className="mt-2 text-sm" role="status">関連ワードは未取得です。検索結果は利用できます。</p> : result.suggestions.length === 0 ? <p className="mt-2 text-sm text-gray-500">関連ワードは見つかりませんでした。</p> : <div className="mt-2 flex flex-wrap gap-2">{result.suggestions.map(suggestion => <button key={suggestion.term} className="rounded-full bg-blue-50 px-3 py-1.5 text-sm text-blue-700 dark:bg-blue-900/30 dark:text-blue-300" onClick={() => void search(suggestion.term, result.country)}>{suggestion.term}</button>)}</div>}
        <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">関連ワードの出典: App Storeサジェスト。表示順は検索需要の順位ではありません。</p>
        {result.results.length === 0 ? <p className="mt-5" role="status">該当アプリは見つかりませんでした。別のキーワードで検索してください。</p> : <ol className="mt-5 divide-y divide-gray-200 dark:divide-gray-700">{result.results.map(app => <li key={app.bundle_id} className="flex items-start gap-3 py-4">
          <span className="w-9 shrink-0 pt-1 text-lg font-bold text-blue-600">{app.rank}</span>
          <div className="min-w-0 flex-1"><button className="text-left font-semibold text-blue-700 underline dark:text-blue-300" aria-expanded={selectedApp?.bundle_id === app.bundle_id} onClick={() => setSelectedApp(selectedApp?.bundle_id === app.bundle_id ? null : app)}>{app.name}</button><p className="mt-1 break-words text-sm text-gray-500 dark:text-gray-400">{app.developer}</p><p className="mt-1 text-xs text-gray-500 dark:text-gray-400">評価 {app.rating_count > 0 ? `${app.rating.toFixed(1)} / 評価数 ${app.rating_count.toLocaleString()}` : '未取得'}</p>
        {selectedApp?.bundle_id === app.bundle_id && <article className="mt-4 rounded-lg border border-blue-200 p-4 dark:border-blue-800">
          <h3 className="font-semibold">{selectedApp.name}</h3>
          <p className="mt-2 max-h-64 overflow-y-auto whitespace-pre-wrap break-words text-sm">{selectedApp.description || '説明文は未取得です。'}</p>
          <p className="mt-2 break-all text-xs text-gray-500">{selectedApp.bundle_id}</p>
          <div className="mt-4 flex flex-wrap gap-4">{safeURL(selectedApp.store_url) && <a className="text-blue-600 underline dark:text-blue-300" href={safeURL(selectedApp.store_url)} target="_blank" rel="noreferrer">App Storeで見る</a>}<button className="text-blue-600 underline dark:text-blue-300" onClick={() => void search(selectedApp.name, result.country)}>このアプリ名で関連アプリを探す</button><button className="text-sm text-gray-500 underline" onClick={() => setSelectedApp(null)}>詳細を閉じる</button></div>
        </article>}
          </div>
        </li>)}</ol>}
      </section>}
      <section className={panel}>
        <h2 className="text-xl font-semibold">用途・困りごとから候補とASO案を考える</h2>
        <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">誰が、何に困り、アプリで何ができるかを入力してください。AIの候補は仮説です。検索で実際の競合や関連性を確認できます。</p>
        <form className="mt-4 space-y-3" onSubmit={event => { event.preventDefault(); void generateIdeas() }}>
          <label className="block text-sm">アプリの用途・困りごと
            <textarea className={`${field} mt-1`} rows={3} maxLength={1000} placeholder="例: 毎日の支出入力が続かない一人暮らし向け。レシート撮影で家計簿をつけたい。" value={purpose} onChange={event => { resetIdeas(); setPurpose(event.target.value) }} />
          </label>
          <p className="text-sm text-gray-500">対象国: {countryName(country)}</p>
          <button className={button} disabled={!purpose.trim() || generating}>{generating ? '提案を作成中…' : '候補とASO案を提案'}</button>
        </form>
        {generating && <p className="mt-3" role="status">AI提案を取得中です…</p>}
        {ideasError && <p className="mt-3 text-red-600 dark:text-red-400" role="alert">{ideasError}</p>}
        {ideas && <div className="mt-6 space-y-5">
          <div className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-900/20 dark:text-amber-200">AIによる仮説・文案です。需要・成長率・競合数・検索順位は未取得です。有望さは未検証で、機能や対象国との一致を確認してから使ってください。</div>
          <p className="text-sm">対象国: {countryName(ideas.country)} / 用途: {ideas.purpose}</p>
          <p className="text-xs text-gray-500 dark:text-gray-400">出典: {ideas.source} / 作成時刻: {timestamp(ideas.fetched_at)}（市場データの更新時刻ではありません）</p>
          <div><h3 className="font-semibold">検証するキーワード候補</h3><ul className="mt-2 space-y-3">{ideas.candidates.map(candidate => <li key={candidate.term} className="rounded-lg bg-gray-50 p-3 dark:bg-gray-800"><button className="font-medium text-blue-700 underline dark:text-blue-300" onClick={() => void search(candidate.term, ideas.country)}>{candidate.term}を検索</button><p className="mt-1 text-sm">関連性の仮説・理由: {candidate.reason}</p>{renderPopularity(candidate.term)}<p className="mt-1 text-xs text-gray-500 dark:text-gray-400">需要の伸び・競合・順位: 未取得。候補の検索で競合アプリを確認できます。</p></li>)}</ul></div>
          <dl className="space-y-3 text-sm"><div><dt className="font-semibold">ターゲット案</dt><dd className="mt-1">{ideas.target}</dd></div><div><dt className="font-semibold">タイトル案</dt><dd className="mt-1">{ideas.title}</dd></div><div><dt className="font-semibold">サブタイトル案</dt><dd className="mt-1">{ideas.subtitle}</dd></div><div><dt className="font-semibold">keywords案</dt><dd className="mt-1">{ideas.keywords.join(', ')}</dd></div></dl>
          <div><h3 className="font-semibold">スクリーンショット案</h3><ol className="mt-2 list-inside list-decimal space-y-2 text-sm">{ideas.screenshots.map((copy, index) => <li key={index}>{copy}</li>)}</ol></div>
          <div><h3 className="font-semibold">優先順位と効果確認</h3><ol className="mt-2 list-inside list-decimal space-y-3 text-sm">{ideas.priorities.map((priority, index) => <li key={index}><span className="font-medium">{priority.action}</span><p className="mt-1">確認指標: {priority.metric}</p></li>)}</ol><p className="mt-3 text-xs text-gray-500 dark:text-gray-400">変更前後で同じ国・期間条件を比較してください。登録アプリの順位履歴・App Store Connect分析は既存の監視画面で確認できます。</p></div>
        </div>}
      </section>
    </div>
  )
}

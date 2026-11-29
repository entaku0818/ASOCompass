'use client'

import { useEffect, useState } from 'react'
import { getAppStoreSuggestions, getKeywordCache, CachedKeyword } from '@/lib/api'

import type { DiscoveryEvidence } from '@/lib/discoveryEvidence'
export type { DiscoveryEvidence } from '@/lib/discoveryEvidence'

type Theme = { seed: string; target: string }
const TARGETS = ['音声を記録・振り返りたい人', '支出を管理したい人', '睡眠の悩みを持つ人', '学習を続けたい人']
const SEEDS: Record<string, string[]> = {
  jp: ['録音', '家計簿', '睡眠', '勉強'], us: ['record', 'budget', 'sleep', 'study'], gb: ['record', 'budget', 'sleep', 'study'],
  de: ['aufnahme', 'haushaltsbuch', 'schlaf', 'lernen'], fr: ['enregistrement', 'budget', 'sommeil', 'étudier'],
  cn: ['录音', '记账', '睡眠', '学习'], kr: ['녹음', '가계부', '수면', '공부'],
}
const API_URL = process.env.NEXT_PUBLIC_API_URL || 'https://aso-api-671942133800.asia-northeast1.run.app'
const OLD_AFTER_MS = 7 * 24 * 60 * 60 * 1000
const panel = 'rounded-xl border border-gray-200 bg-white p-5 dark:border-gray-700 dark:bg-[#12161e]'
const time = (value: string) => Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleString('ja-JP') : '不明'
const sourceURL = (path: string, params: Record<string, string>) => `${API_URL}/api/public/${path}?${new URLSearchParams(params)}`
function limited<T>(promise: Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('timeout')), 12000)
    promise.then(value => { clearTimeout(timeout); resolve(value) }, error => { clearTimeout(timeout); reject(error) })
  })
}
function validASA(entry: CachedKeyword, country: string) {
  return entry.country === country && typeof entry.keyword === 'string' && entry.keyword.trim() &&
    Number.isFinite(entry.popularity) && entry.popularity >= 0 && entry.popularity <= 100
}
type Snapshot = { country: string; candidates: DiscoveryEvidence[]; scores: DiscoveryEvidence[]; failedThemes: number; asaFailed: boolean }

export default function KeywordDiscovery({ country, onSelect }: { country: string; onSelect: (term: string, evidence: DiscoveryEvidence) => void }) {
  const [revision, setRevision] = useState(0)
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null)
  const [loading, setLoading] = useState(true)
  const visible = snapshot?.country === country ? snapshot : null
  const themes: Theme[] = (SEEDS[country] || []).map((seed, index) => ({ seed, target: TARGETS[index] }))

  useEffect(() => {
    let active = true
    setSnapshot(null); setLoading(true)
    const selectedThemes = (SEEDS[country] || []).map((seed, index) => ({ seed, target: TARGETS[index] }))
    const requests = selectedThemes.map(theme => limited(getAppStoreSuggestions(theme.seed, country, 'ios')).then(rows => ({ theme, rows, received: new Date().toISOString() })))
    void Promise.allSettled([limited(getKeywordCache(country, '', 100)), ...requests]).then(results => {
      if (!active) return
      const [asaResult, ...suggestionResults] = results
      const candidates: DiscoveryEvidence[] = []
      const seen = new Set<string>()
      let failedThemes = 0
      for (const result of suggestionResults) {
        if (result.status === 'rejected') { failedThemes++; continue }
        const { theme, rows, received } = result.value as { theme: Theme; rows: { term: string }[]; received: string }
        if (!Array.isArray(rows)) { failedThemes++; continue }
        let included = 0
        for (const row of rows) {
          if (typeof row.term !== 'string' || !row.term.trim()) continue
          const term = row.term.trim()
          const key = term.toLocaleLowerCase()
          if (seen.has(key)) continue
          seen.add(key)
          candidates.push({ term, country, seed: theme.seed, source: 'App Storeサジェスト（既存公開API経由）',
            source_url: sourceURL('keyword-suggestions', { term: theme.seed, country, platform: 'ios' }), fetched_at: received,
            assessment: 'hot_unverified', popularity: null, period: '単発観測・比較期間なし。出典の更新時刻は不明。', target_hypothesis: theme.target })
          included++
          if (included >= 6 || candidates.length >= 24) break
        }
      }
      const scoreRows = asaResult.status === 'fulfilled' && Array.isArray(asaResult.value) ? asaResult.value as CachedKeyword[] : []
      const scoreSeen = new Set<string>()
      const scores = scoreRows.filter(row => {
        if (!validASA(row, country)) return false
        const key = row.keyword.trim().toLocaleLowerCase()
        if (scoreSeen.has(key)) return false
        scoreSeen.add(key); return true
      }).sort((a, b) => b.popularity - a.popularity).slice(0, 12).map(row => ({
        term: row.keyword.trim(), country, source: 'Apple Search Ads popularity cache',
        source_url: sourceURL('keyword-search', { country, limit: '100' }), fetched_at: row.fetched_at,
        assessment: 'asa_popularity' as const, popularity: row.popularity,
        period: '既存ASAの5段階値×20。キャッシュの単発観測・比較期間なし。検索回数・成長率ではありません。', target_hypothesis: '語の用途に合う利用者を、競合アプリで確認してください',
      }))
      setSnapshot({ country, candidates, scores, failedThemes, asaFailed: asaResult.status === 'rejected' || !Array.isArray(asaResult.value) })
      setLoading(false)
    })
    return () => { active = false }
  }, [country, revision])

  function card(evidence: DiscoveryEvidence) {
    const old = !Number.isFinite(Date.parse(evidence.fetched_at)) || Date.now() - Date.parse(evidence.fetched_at) > OLD_AFTER_MS
    return <li key={`${evidence.assessment}:${evidence.term}`} className="rounded-lg border border-gray-200 p-3 dark:border-gray-700">
      <button type="button" className="text-left font-semibold text-blue-700 underline dark:text-blue-300" onClick={() => onSelect(evidence.term, evidence)} aria-label={`${evidence.term}を${country.toUpperCase()}で探索`}>{evidence.term}</button>
      <p className="mt-1 text-xs">{country.toUpperCase()} / {evidence.assessment === 'hot_unverified' ? 'ホット未検証' : `既存ASA参考スコア ${evidence.popularity}（5段階値×20）`}</p>
      {evidence.assessment === 'asa_popularity' && old && <p className="mt-1 text-xs text-amber-700 dark:text-amber-300">古いデータまたは取得時刻不明（7日超を古いと表示）。現在の人気は未確認。</p>}
      <p className="mt-2 text-sm">ターゲット仮説：{evidence.target_hypothesis}</p>
      <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">{evidence.seed ? `起点テーマ「${evidence.seed}」に対する実サジェスト。` : ''}<a className="underline" href={evidence.source_url} target="_blank" rel="noreferrer">出典：{evidence.source}</a></p>
      <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{evidence.assessment === 'hot_unverified' ? '応答受信' : '元データ取得'}：{time(evidence.fetched_at)} / {evidence.period}</p>
    </li>
  }
  return <section className={`${panel} text-gray-900 dark:text-gray-100`} aria-label="国別キーワードの発見">
    <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-xl font-semibold">狙い目を探す：キーワード候補</h2><button type="button" className="rounded-lg border border-gray-300 px-3 py-2 text-sm dark:border-gray-600" onClick={() => { setSnapshot(null); setLoading(true); setRevision(value => value + 1) }} disabled={loading}>候補を再取得</button></div>
    <p className="mt-2 text-sm">国・ストアで選んだ{country.toUpperCase()}の語から、監視登録・アプリ選択なしで探索できます。語を選ぶ → 上位アプリ・競争根拠を確認 → 判断材料に追加 → レポートをコピー。</p>
    <p className="mt-2 text-sm">ホット未検証：検索回数・需要の伸び・成長率は未取得です。サジェストの表示順や検索件数・順位は、人気や需要の根拠ではありません。</p>
    <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">起点テーマ：{themes.map(theme => theme.seed).join(' / ')}。用途を広く調べるための編集上の選択で、人気順ではありません。ターゲットは仮説です。ブランド名など用途と一致しない語も含まれるため、競合で関連性を確認してください。App Store検索候補の実応答から各テーマ最大6語、全体最大24語を表示します。</p>
    {(loading || !visible) && <p className="mt-4 text-sm" role="status">{country.toUpperCase()}の実データから候補を取得中…</p>}
    {visible && <>
      <h3 className="mt-5 font-semibold">需要の参考：既存ASA参考スコア</h3>
      {visible.asaFailed ? <p className="mt-2 text-sm" role="status">ASAデータ接続エラー：人気スコアは未取得です。下の探索候補は利用できます。</p> : visible.scores.length === 0 ? <p className="mt-2 text-sm">ASA人気スコアは未取得（一致する国の保存データなし）。既存のApple Ads連携が必要で、この画面では広告出稿・キー作成を行いません。</p> : <ul className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-3" aria-label="既存ASA参考スコアのある候補">{visible.scores.map(card)}</ul>}
      <h3 className="mt-5 font-semibold">実サジェストから発見する候補 — ホット未検証</h3>
      {visible.failedThemes > 0 && <p className="mt-2 text-sm" role="alert">{visible.failedThemes} / {themes.length}テーマの取得に失敗しました。取得できた候補だけ表示しています。再取得できます。</p>}
      {visible.candidates.length === 0 && <p className="mt-3 text-sm">表示できる候補がありません。取得失敗や候補なしは、需要ゼロを意味しません。再取得するか、下のキーワード検索をご利用ください。</p>}
      <ul className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-3" aria-label="実サジェストの探索候補">{visible.candidates.map(card)}</ul>
    </>}
  </section>
}

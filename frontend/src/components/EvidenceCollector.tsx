'use client'

import { useRef, useState } from 'react'
import type { KeywordExploration } from '@/lib/api'
import { addEvidenceQuery, ASAEvidence, captureQuery, EvidenceQuery, formatASOReport, ListingContext, MAX_EVIDENCE_QUERIES, queryKey } from '@/lib/asoEvidence'

const field = 'mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-gray-900 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100'
const labels: { key: keyof ListingContext; label: string; placeholder: string }[] = [
  { key: 'purpose', label: 'アプリの用途・困りごと', placeholder: '誰が何に困り、アプリのどの機能で解決するか' },
  { key: 'title', label: '現在のタイトル（任意）', placeholder: '現在ストアに掲載しているタイトル' },
  { key: 'subtitle', label: 'サブタイトル / Google Playの短い説明（任意）', placeholder: '現在のサブタイトル' },
  { key: 'keywords', label: '現在のkeywords（iOSのみ・任意）', placeholder: '現在のキーワード欄' },
  { key: 'screenshots', label: 'スクリーンショット・補足メモ（任意）', placeholder: '現在の各画像の内容、訴求、その他相談したいこと' },
]

export default function EvidenceCollector({ result, asa }: { result: KeywordExploration | null; asa: ASAEvidence | null }) {
  const [saved, setSaved] = useState<EvidenceQuery[]>([])
  const [context, setContext] = useState<ListingContext>({ purpose: '', title: '', subtitle: '', keywords: '', screenshots: '' })
  const [copyState, setCopyState] = useState<'idle' | 'copying' | 'success' | 'error'>('idle')
  const [saveMessage, setSaveMessage] = useState('')
  const copyRequest = useRef(0)
  const report = formatASOReport(context, saved)
  const replacing = result ? saved.some(query => queryKey(query) === queryKey(result)) : false
  const atLimit = saved.length >= MAX_EVIDENCE_QUERIES && !replacing
  function invalidateCopy() { copyRequest.current++; setCopyState('idle') }
  function save() {
    if (!result || !asa || atLimit) return
    invalidateCopy()
    setSaved(previous => addEvidenceQuery(previous, captureQuery(result, asa)))
    setSaveMessage(`「${result.term}」 (${result.country.toUpperCase()}) を${replacing ? '更新' : '追加'}しました。`)
  }
  async function copy() {
    const request = ++copyRequest.current
    setCopyState('copying')
    try {
      if (!navigator.clipboard?.writeText) throw new Error('clipboard unavailable')
      await navigator.clipboard.writeText(report)
      if (copyRequest.current === request) setCopyState('success')
    } catch {
      if (copyRequest.current === request) setCopyState('error')
    }
  }
  return <section className="rounded-xl border border-gray-200 bg-white p-5 dark:border-gray-700 dark:bg-[#12161e]">
    <h2 className="text-xl font-semibold">ASOの判断材料を集める</h2>
    <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">検索結果と現在の掲載情報をレポートにまとめ、普段使っているAIや相談相手へ渡せます。この画面からAIへの送信・自動提案は行いません。レポート作成でAI API料金は発生しません。貼り付け先の利用条件は別です。</p>
    <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">保存はこの画面を開いている間だけです。再読み込みやこの画面からの移動で失われます。最大5検索・各上位10アプリ・説明文は各1,000文字までをレポートに含め、省略件数を明記します。</p>
    <div className="mt-4 flex flex-wrap items-center gap-3">
      <button type="button" onClick={save} disabled={!result || !asa || atLimit} className="rounded-lg bg-blue-600 px-4 py-2 font-medium text-white hover:bg-blue-700 disabled:opacity-50">判断材料に追加</button>
      <span className="text-sm">保存済み {saved.length} / {MAX_EVIDENCE_QUERIES}検索</span>
    </div>
    <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">{result ? `追加対象: 「${result.term}」 (${result.country.toUpperCase()})。同じ国・キーワードは最新の取得結果で置き換えます。` : '上でキーワードを検索してから追加してください。'}</p>
    {atLimit && <p className="mt-2 text-sm" role="status">上限の5検索です。別の検索を追加するには保存済みの材料を削除してください。</p>}
    {saveMessage && <p className="mt-2 text-sm" role="status">{saveMessage}</p>}
    {saved.length > 0 && <ul className="mt-3 space-y-2" aria-label="保存済みの判断材料">{saved.map(query => <li key={queryKey(query)} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-gray-50 p-3 text-sm dark:bg-gray-800"><div><p>「{query.term}」 / {query.country.toUpperCase()}</p><p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{query.source} / 取得: {query.fetched_at} / {query.included_app_count}件を収録・{query.omitted_app_count}件を省略</p></div><button type="button" className="text-blue-600 underline dark:text-blue-300" aria-label={`${query.country.toUpperCase()} ${query.term}を判断材料から削除`} onClick={() => { invalidateCopy(); setSaveMessage(''); setSaved(previous => previous.filter(item => queryKey(item) !== queryKey(query))) }}>削除</button></li>)}</ul>}
    <fieldset className="mt-5 space-y-3">
      <legend className="font-semibold">相談するアプリの情報</legend>
      {labels.filter(({ key }) => key === 'purpose').map(({ key, label, placeholder }) => <label key={key} className="block text-sm">{label}<textarea className={field} rows={key === 'purpose' || key === 'screenshots' ? 3 : 2} maxLength={key === 'screenshots' ? 3000 : 1000} placeholder={placeholder} value={context[key]} onChange={event => { invalidateCopy(); setContext(previous => ({ ...previous, [key]: event.target.value })) }} /></label>)}
      <details className="rounded-lg border border-gray-200 p-3 dark:border-gray-700">
        <summary className="cursor-pointer text-sm font-medium">現在の掲載情報・メモを追加（任意）</summary>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">{labels.filter(({ key }) => key !== 'purpose').map(({ key, label, placeholder }) => <label key={key} className="block text-sm">{label}<textarea className={field} rows={2} maxLength={key === 'screenshots' ? 3000 : 1000} placeholder={placeholder} value={context[key]} onChange={event => { invalidateCopy(); setContext(previous => ({ ...previous, [key]: event.target.value })) }} /></label>)}</div>
      </details>
    </fieldset>
    <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">レポートは取得した根拠と判断の依頼文です。改善案や未取得の数値を生成しません。コピーする前に入力内容と共有先を確認してください。</p>
    <button type="button" className="mt-4 rounded-lg bg-blue-600 px-4 py-2 font-medium text-white hover:bg-blue-700 disabled:opacity-50" disabled={saved.length === 0 || !context.purpose.trim() || copyState === 'copying'} onClick={() => void copy()}>{copyState === 'copying' ? 'コピー中…' : '判断用レポートをコピー'}</button>
    {saved.length > 0 && !context.purpose.trim() && <p className="mt-2 text-sm">用途・困りごとを入力するとコピーできます。</p>}
    {copyState === 'success' && <p className="mt-2 text-sm" role="status">判断用レポートをコピーしました。</p>}
    {copyState === 'error' && <p className="mt-2 text-sm" role="alert">自動コピーできませんでした。下のプレビューを選択して手動でコピーしてください。</p>}
    <label className="mt-4 block text-sm">判断用レポートのプレビュー（手動コピー可）<textarea className={`${field} font-mono text-xs`} rows={5} readOnly value={report} onFocus={event => event.currentTarget.select()} /></label>
  </section>
}

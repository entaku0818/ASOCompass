'use client'

import type { KeywordExploration } from '@/lib/api'
import { analyzeCompetition } from '@/lib/competitionEvidence'

const date = (value?: string) => value && Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleString('ja-JP') : '未取得'
const number = (value: number | null) => value === null ? '未取得' : value.toLocaleString()

export default function CompetitionEvidence({ result }: { result: KeywordExploration }) {
  const evidence = analyzeCompetition(result)
  const safeURL = /^https:\/\//.test(result.source_url) ? result.source_url : undefined
  return <section className="mt-5 rounded-xl border border-blue-200 bg-blue-50/50 p-4 dark:border-blue-800 dark:bg-blue-950/20" aria-label="競争の観測根拠">
    <h3 className="text-lg font-semibold">狙い目を探す：競争の観測根拠</h3>
    <p className="mt-2 text-sm">上位の競争を比べる代理指標です。評価件数が少ない・タイトルに語がないだけでは、勝てる確率・需要・競争の強弱は判断できません。自アプリとの相性は未確認です。</p>
    <p className="mt-2 text-xs">対象国：{result.country.toUpperCase()} / 検索語：{result.term} / 取得：{date(result.fetched_at)} / <a className="underline" href={safeURL} target="_blank" rel="noreferrer">出典：{result.source}</a></p>
    <p className="mt-1 text-xs">母数：取得{evidence.total_returned}件のうち上位{evidence.sample_size}件（最大10件）。{result.source}の取得順・検索上限50件、端末ストアの自然順位ではありません。比較する場合は同じ国・検索条件・時点をそろえてください。</p>
    <dl className="mt-4 grid gap-3 sm:grid-cols-2">
      <div className="rounded-lg bg-white p-3 dark:bg-gray-800"><dt className="font-semibold">評価件数（レビュー本文数ではありません）</dt><dd className="mt-1 text-sm">中央値 {number(evidence.rating_count.median)}件 / 範囲 {number(evidence.rating_count.min)}〜{number(evidence.rating_count.max)}件</dd><dd className="mt-1 text-xs">観測 {evidence.rating_count.observed_count} / {evidence.sample_size}件、未取得 {evidence.rating_count.missing_count}件。需要の指標ではありません。</dd></div>
      <div className="rounded-lg bg-white p-3 dark:bg-gray-800"><dt className="font-semibold">タイトルのキーワード照合</dt><dd className="mt-1 text-sm">一致 {evidence.title_match.matched}件 / 不一致 {evidence.title_match.unmatched}件 / 判定不可 {evidence.title_match.unknown}件</dd><dd className="mt-1 text-xs">照合語：{evidence.title_match.tokens.join(' / ') || 'なし'}。{evidence.title_match.method}。意味的な用途適合の判定ではありません。</dd></div>
    </dl>
    <details className="mt-4 rounded-lg border border-gray-200 p-3 dark:border-gray-700" open>
      <summary className="cursor-pointer font-semibold">上位{evidence.sample_size}件の公開・更新日時</summary>
      <p className="mt-2 text-xs">現行版公開日を取得できたアプリ：{evidence.dates.current_version_release_date.observed_count} / {evidence.sample_size}件。初回公開日は更新日ではありません。公開日だけで活発さや競争を断定しません。</p>
      <ul className="mt-3 space-y-2">{result.results.slice(0, 10).map(app => <li key={app.bundle_id} className="text-xs"><p className="font-medium">{app.rank}. {app.name}</p><p>現行版公開日（更新）：{date(app.current_version_release_date)} / 初回公開日：{date(app.release_date)}</p></li>)}</ul>
    </details>
    <h4 className="mt-5 font-semibold">用途を絞るための条件付きASO案</h4>
    <p className="mt-1 text-xs">観測と定型ルールに基づく検討案です。AI APIは使いません。実機能・対象言語・自アプリの用途と合う場合だけ採用し、効果を確認してください。</p>
    <ul className="mt-3 space-y-3">{evidence.advice.map((advice, index) => <li key={index} className="rounded-lg bg-white p-3 text-sm dark:bg-gray-800">
      <p className="font-medium">条件：{advice.condition}</p><p className="mt-1">ターゲット仮説：{advice.target_hypothesis}</p><p className="mt-1">用途の絞り方：{advice.narrowing}</p><p className="mt-1">タイトル案：{advice.title_example}</p><p className="mt-1">スクショ案：{advice.screenshot_example}</p><p className="mt-1 text-xs">確認指標：{advice.verification}</p>
    </li>)}</ul>
    {evidence.sample_size === 0 && <p className="mt-3 text-sm">比較できるアプリがありません。競争がないことを意味しません。</p>}
    <p className="mt-3 text-xs">「判断材料に追加」で、競争根拠・照合方法・条件付き案もコピー用レポートに含まれます。需要・成長率・勝率は未取得です。</p>
  </section>
}

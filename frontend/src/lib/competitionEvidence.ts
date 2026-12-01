import type { ExplorationApp, KeywordExploration } from '@/lib/api'

const TITLE_METHOD = 'NFKC・小文字化後、空白や記号で分けた検索語がすべてタイトルに部分文字列として含まれるかを照合。意味的な用途適合の判定ではありません。'
type ObservedApp = ExplorationApp & { rating_count_available?: boolean; release_date?: string | null; current_version_release_date?: string | null }
export function titleTokens(term: string): string[] {
  return Array.from(new Set(term.normalize('NFKC').toLocaleLowerCase().split(new RegExp('[^\\p{L}\\p{N}]+', 'u')).filter(Boolean)))
}
function validDate(value: unknown): boolean {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)) return false
  const parsed = new Date(value)
  return Number.isFinite(parsed.getTime()) && parsed.getUTCFullYear() > 1
}
export function analyzeCompetition(result: KeywordExploration) {
  const sample = result.results.slice(0, 10) as ObservedApp[]
  const reviews = sample.filter(app => app.rating_count_available !== false).map(app => app.rating_count).filter(value => typeof value === 'number' && Number.isFinite(value) && value >= 0).sort((a, b) => a - b)
  const middle = Math.floor(reviews.length / 2)
  const median = reviews.length === 0 ? null : reviews.length % 2 ? reviews[middle] : (reviews[middle - 1] + reviews[middle]) / 2
  const tokens = titleTokens(result.term)
  let matched = 0, unmatched = 0, unknown = 0
  for (const app of sample) {
    if (!tokens.length || typeof app.name !== 'string' || !app.name.trim()) { unknown++; continue }
    const title = app.name.normalize('NFKC').toLocaleLowerCase()
    if (tokens.every(token => title.includes(token))) matched++
    else unmatched++
  }
  const updates = sample.filter(app => validDate(app.current_version_release_date)).length
  const releases = sample.filter(app => validDate(app.release_date)).length
  const target = result.discovery?.target_hypothesis || 'この検索語の用途を必要とする利用者（仮説。競合の説明と実際の困りごとの確認が必要）'
  const query = result.term.trim() || '選んだ用途'
  // Editorial use-case examples, explicitly conditional; these do not classify app capabilities.
  const theme = `${result.discovery?.seed || ''} ${query}`.toLocaleLowerCase()
  const examples = /録音|record|录音|녹음|aufnahme|enregistrement/.test(theme)
    ? { use: '会議後の聞き返し、または語学の発音復習のどちらか一場面', title: result.country === 'jp' ? '会議録音 — 聞き返して振り返る' : `${query} — Review meetings`, shot: '「会議後、必要な箇所を聞き返す」：録音開始から再生までを実画面で示す。該当機能がある場合だけ、区間再生や速度変更を次の画像で説明' }
    : /家計簿|budget|记账|가계부|haushaltsbuch/.test(theme)
      ? { use: '日々の支出入力、または月末の予算振り返りのどちらか一場面', title: result.country === 'jp' ? '家計簿 — 毎日の支出を振り返る' : `${query} — Review daily spending`, shot: '「今日の支出を記録して確認」：実際の入力画面と集計結果を並べる。自動入力や共有は実機能がある場合だけ説明' }
      : /睡眠|sleep|schlaf|sommeil|수면/.test(theme)
        ? { use: '就寝前の習慣づくり、または起床後の記録振り返りのどちらか一場面', title: result.country === 'jp' ? '睡眠記録 — 朝の振り返り習慣' : `${query} — Morning review`, shot: '「朝に昨夜の記録を振り返る」：実際に取得できる記録画面を見せる。医学的な改善や精度は根拠なしに主張しない' }
        : /勉強|study|lernen|étudier|学习|공부/.test(theme)
          ? { use: '学習を始める準備、または一日の学習記録の振り返りのどちらか一場面', title: result.country === 'jp' ? '勉強記録 — 今日の学習を振り返る' : `${query} — Review your study`, shot: '「今日の学習を記録して振り返る」：実際の記録操作と結果画面を示す。成績向上は根拠なしに約束しない' }
          : { use: `「${query}」の開始操作から結果の確認までの一場面`, title: `「${query}」の用途と一つの実機能を組み合わせる`, shot: `「${query}」を使う一場面を示し、開始操作と結果の実画面を順に見せる` }
  const advice = sample.length === 0 ? [] : [
    {
      condition: `上位${sample.length}件のうち検索語の全要素がタイトルに含まれないものが${unmatched}件。語句照合のみで、競合が用途に対応していないとは限りません。`,
      target_hypothesis: target,
      narrowing: `編集上の用途仮説：${examples.use}に絞る案。該当する実機能がある場合だけ検討し、競合の説明・実画面と照合してください。語句不一致は未対応の証拠ではありません。`,
      title_example: `実機能が検索意図と一致する場合だけ：「${examples.title}」。文字数・対象国の言語も確認してください。`,
      screenshot_example: `「${query}」を想定し、実機能がある場合の1枚目案：${examples.shot}。実装していない機能は載せません。`,
      verification: '同じ国・検索条件でタイトル照合を比較し、変更後は検索経由のインプレッション・初回ダウンロード・コンバージョン率を確認。自アプリの数値は別途取得が必要です。',
    },
    {
      condition: reviews.length ? `評価件数を取得した${reviews.length}件の中央値は${median}、範囲は${reviews[0]}〜${reviews[reviews.length - 1]}件。これは累積評価の観測値です。` : '評価件数は未取得です。レビュー規模を使う比較は保留してください。',
      target_hypothesis: target,
      narrowing: '評価件数の大小だけで参入判断せず、同じ国の別候補も同条件で検索し、利用場面・競合の実機能・ユーザーの困りごとを照合してください。',
      title_example: `同じ機能を実際に提供できる場合の副題案：「${query}の操作と結果がひと目でわかる」。機能の優位性を主張する前に実機で確認してください。`,
      screenshot_example: '2枚目以降の案：「使う場面 → 操作 → 得られる結果」を実画面で順に示す。競合が多く見せる用途との違いが実機能にある場合だけ、その違いを具体化します。',
      verification: `現行版公開日時は${updates}/${sample.length}件で取得。初回公開日を更新日として補完しません。需要量と需要の伸びは別の正規データが取得できるまで未判定です。`,
    },
  ]
  return {
    sample_size: sample.length, total_returned: result.results.length,
    provenance: { term: result.term, country: result.country, source: result.source, source_url: result.source_url, fetched_at: result.fetched_at, platform: result.platform || 'ios', selection: `${result.source}取得順の上位最大10件`, request_limit: 50 },
    rating_count: { observed_count: reviews.length, missing_count: sample.length - reviews.length, median, min: reviews.length ? reviews[0] : null, max: reviews.length ? reviews[reviews.length - 1] : null },
    title_match: { tokens, method: TITLE_METHOD, matched, unmatched, unknown },
    dates: { current_version_release_date: { observed_count: updates, missing_count: sample.length - updates }, release_date: { observed_count: releases, missing_count: sample.length - releases } },
    advice,
    guardrails: [
      '競争の代理指標です。少ない評価件数やタイトルの語句不一致から、勝てる確率・競争の弱さ・需要を判断しません。',
      '評価件数はレビュー本文の件数ではありません。国のストアでAPIが返した累積評価件数です。取得件数は市場全体の競合数ではありません。',
      '候補を比較する場合は同じ国・同じストア・同じ取得元・取得上限50件・先頭最大10件という条件と取得時刻をそろえて確認してください。時点の違いも記録します。',
      '自アプリ未選択の条件付き訴求案です。自アプリとの相性、機能優位性、需要、需要の伸びは未判定です。',
    ],
  }
}
export type CompetitionEvidence = ReturnType<typeof analyzeCompetition>

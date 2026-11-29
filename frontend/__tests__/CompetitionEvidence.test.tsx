import '@testing-library/jest-dom'
import { render, screen } from '@testing-library/react'
import CompetitionEvidence from '@/components/CompetitionEvidence'
import type { KeywordExploration } from '@/lib/api'

const result: KeywordExploration = { term: '会議 録音', country: 'jp', source: 'iTunes Search API', source_url: 'https://itunes.apple.com/search?term=test', fetched_at: '2026-11-30T00:00:00Z', results: [{rank:1,bundle_id:'app.one',name:'会議を録音',developer:'D',description:'',store_url:'',icon_url:'',rating:4,rating_count:12,release_date:'2020-01-01T00:00:00Z',current_version_release_date:'2026-11-20T00:00:00Z'}], suggestions:[],demand:null,growth_rate:null,competition:null }
it('shows observed competition with explicit sample, lexical scope and distinct dates', () => {
  render(<CompetitionEvidence result={result} />)
  expect(screen.getByRole('region', { name:'競争の観測根拠' })).toBeInTheDocument()
  expect(screen.getByText(/中央値 12件/)).toBeInTheDocument()
  expect(screen.getByText(/一致 1件 \/ 不一致 0件/)).toBeInTheDocument()
  expect(screen.getByText(/取得1件のうち上位1件/)).toBeInTheDocument()
  expect(screen.getByText(/意味的な用途適合の判定ではありません/)).toBeInTheDocument()
  expect(screen.getByText(/現行版公開日（更新）：/)).toHaveTextContent('初回公開日')
  expect(screen.getByText(/自アプリとの相性は未確認/)).toBeInTheDocument()
})
it('does not treat empty observations as a competition-free opportunity', () => {
  render(<CompetitionEvidence result={{...result,results:[]}} />)
  expect(screen.getByText(/競争がないことを意味しません/)).toBeInTheDocument()
})

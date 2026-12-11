'use client'

import { useCallback, useEffect, useState } from 'react'
import { getAppKeywordSearchResults, SearchResult } from '@/lib/api'

export function useKeywordSearchResults(appId: string) {
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState<{ appId: string; results: Record<string, SearchResult[]>; loading: boolean; error: boolean }>({ appId, results: {}, loading: true, error: false })
  useEffect(() => {
    if (!appId) return
    let active = true
    setState({ appId, results: {}, loading: true, error: false })
    getAppKeywordSearchResults(appId).then(snapshots => {
      if (active) setState({ appId, results: Object.fromEntries(snapshots.map(snapshot => [snapshot.keyword_id, snapshot.results])), loading: false, error: false })
    }).catch(() => {
      if (active) setState({ appId, results: {}, loading: false, error: true })
    })
    return () => { active = false }
  }, [appId, attempt])
  const retry = useCallback(() => setAttempt(value => value + 1), [])
  return state.appId === appId ? { ...state, retry } : { results: {} as Record<string, SearchResult[]>, loading: true, error: false, retry }
}

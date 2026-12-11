'use client'

import { useState, useEffect, Suspense } from 'react'
import { useSearchParams } from 'next/navigation'
import { useApps } from '@/hooks/useApps'
import { KeywordTopApps } from '@/components/KeywordTopApps'
import { useKeywordSearchResults } from '@/hooks/useKeywordSearchResults'
import { useKeywords, KeywordWithRanking } from '@/hooks/useKeywords'
import { useSelectedApp } from '@/hooks/useSelectedApp'
import { useRankingHistory } from '@/hooks/useRankingHistory'
import { App, Ranking, createApp, deleteApp, CreateAppRequest } from '@/lib/api'
import AddAppModal from '@/components/AddAppModal'
import { useAuth } from '@/contexts/AuthContext'
import { UpgradeModal } from '@/components/UpgradeModal'
import { useUpgradeModal } from '@/hooks/useUpgradeModal'
import { OnboardingFlow, shouldShowOnboarding } from '@/components/OnboardingFlow'

function AppSidebar({
  apps,
  selectedApp,
  onSelectApp,
  onAddApp,
  onDeleteApp
}: {
  apps: App[]
  selectedApp: App | null
  onSelectApp: (app: App) => void
  onAddApp: () => void
  onDeleteApp: (app: App) => void
}) {
  return (
    <div className="w-full sm:w-56 shrink-0 bg-gray-900 text-white max-h-48 sm:max-h-none sm:h-full overflow-y-auto">
      <div className="p-4 border-b border-gray-700 flex items-center justify-between">
        <h2 className="text-sm font-semibold text-gray-400">Apps</h2>
        <button
          onClick={onAddApp}
          className="text-gray-400 hover:text-white transition-colors"
          title="アプリを追加"
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
          </svg>
        </button>
      </div>
      <div className="py-2">
        {apps.map((app) => (
          <div
            key={app.id}
            className={`group w-full px-4 py-3 flex items-center gap-3 hover:bg-gray-800 transition-colors cursor-pointer ${
              selectedApp?.id === app.id ? 'bg-gray-800 border-l-2 border-blue-500' : ''
            }`}
            onClick={() => onSelectApp(app)}
          >
            <div className="w-10 h-10 bg-gray-700 rounded-xl flex items-center justify-center text-lg">
              {app.platform === 'ios' ? '📱' : '🤖'}
            </div>
            <div className="text-left overflow-hidden flex-1">
              <div className="text-sm font-medium truncate">{app.name}</div>
              <div className="text-xs text-gray-400">
                {app.platform === 'ios' ? 'iPhone' : 'Android'}
              </div>
            </div>
            <button
              onClick={(e) => {
                e.stopPropagation()
                onDeleteApp(app)
              }}
              className="opacity-0 group-hover:opacity-100 text-gray-500 dark:text-gray-400 hover:text-red-400 transition-opacity"
              title="削除"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
              </svg>
            </button>
          </div>
        ))}
      </div>
    </div>
  )
}

function CountryFlag({ country }: { country: string }) {
  const flags: Record<string, string> = {
    jp: '🇯🇵',
    us: '🇺🇸',
    de: '🇩🇪',
    cn: '🇨🇳',
    kr: '🇰🇷',
    gb: '🇬🇧',
    fr: '🇫🇷',
  }
  return <span>{flags[country.toLowerCase()] || '🌐'}</span>
}

function RankBadge({ rank }: { rank: number | null }) {
  if (rank === null) {
    return <span className="text-gray-400 dark:text-gray-500"># -</span>
  }

  const color = rank <= 10
    ? 'text-green-500'
    : rank <= 50
    ? 'text-yellow-500'
    : rank <= 100
    ? 'text-orange-500'
    : 'text-red-500'

  return <span className={`font-bold ${color}`}># {rank}</span>
}

function ChartIcon({ onClick }: { onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="ml-2 p-1 text-gray-400 dark:text-gray-500 hover:text-blue-500 transition-colors"
      title="順位履歴を表示"
    >
      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 12l3-3 3 3 4-4M8 21l4-4 4 4M3 4h18M4 4v16" />
      </svg>
    </button>
  )
}

function RankingChart({ rankings }: { rankings: Ranking[] }) {
  if (rankings.length === 0) {
    return <p className="text-gray-500 dark:text-gray-400 text-center py-8">データがありません</p>
  }

  const validRankings = rankings.filter(r => r.rank !== null)
  if (validRankings.length === 0) {
    return <p className="text-gray-500 dark:text-gray-400 text-center py-8">順位データがありません</p>
  }

  const maxRank = Math.max(...validRankings.map(r => r.rank!))
  const minRank = Math.min(...validRankings.map(r => r.rank!))
  const chartHeight = 200
  const chartWidth = 400
  const padding = 40

  const getY = (rank: number) => {
    const range = maxRank - minRank || 1
    return padding + ((rank - minRank) / range) * (chartHeight - padding * 2)
  }

  const getX = (index: number) => {
    return padding + (index / (validRankings.length - 1 || 1)) * (chartWidth - padding * 2)
  }

  const points = validRankings.map((r, i) => `${getX(i)},${getY(r.rank!)}`).join(' ')

  return (
    <div className="overflow-x-auto">
      <svg width={chartWidth} height={chartHeight} className="mx-auto">
        {/* Y axis labels */}
        <text x={padding - 5} y={padding} textAnchor="end" className="text-xs fill-gray-500">{minRank}</text>
        <text x={padding - 5} y={chartHeight - padding} textAnchor="end" className="text-xs fill-gray-500">{maxRank}</text>

        {/* Grid lines */}
        <line x1={padding} y1={padding} x2={padding} y2={chartHeight - padding} stroke="#e5e7eb" />
        <line x1={padding} y1={chartHeight - padding} x2={chartWidth - padding} y2={chartHeight - padding} stroke="#e5e7eb" />

        {/* Line chart */}
        <polyline
          fill="none"
          stroke="#3b82f6"
          strokeWidth="2"
          points={points}
        />

        {/* Data points */}
        {validRankings.map((r, i) => (
          <circle
            key={r.id}
            cx={getX(i)}
            cy={getY(r.rank!)}
            r="4"
            fill="#3b82f6"
          />
        ))}
      </svg>

      {/* Date labels */}
      <div className="flex justify-between px-10 text-xs text-gray-500 dark:text-gray-400 mt-2">
        <span>{new Date(validRankings[0].recorded_at).toLocaleDateString('ja-JP')}</span>
        <span>{new Date(validRankings[validRankings.length - 1].recorded_at).toLocaleDateString('ja-JP')}</span>
      </div>
    </div>
  )
}

function RankingModal({
  isOpen,
  onClose,
  keyword,
  rankings,
  isLoading
}: {
  isOpen: boolean
  onClose: () => void
  keyword: string
  rankings: Ranking[]
  isLoading: boolean
}) {
  if (!isOpen) return null

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50" onClick={onClose}>
      <div className="bg-white dark:bg-[#12161e] rounded-lg p-6 max-w-lg w-full mx-4" onClick={e => e.stopPropagation()}>
        <div className="flex justify-between items-center mb-4">
          <h3 className="text-lg font-bold">順位履歴: {keyword}</h3>
          <button onClick={onClose} className="text-gray-400 dark:text-gray-500 hover:text-gray-600 dark:hover:text-gray-400">
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {isLoading ? (
          <p className="text-gray-500 dark:text-gray-400 text-center py-8">読み込み中...</p>
        ) : (
          <RankingChart rankings={rankings} />
        )}

        {/* Recent rankings table */}
        {!isLoading && rankings.length > 0 && (
          <div className="mt-4 max-h-40 overflow-y-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-gray-500 dark:text-gray-400">
                  <th className="text-left py-2">日付</th>
                  <th className="text-right py-2">順位</th>
                </tr>
              </thead>
              <tbody>
                {[...rankings].reverse().slice(0, 10).map(r => (
                  <tr key={r.id} className="border-b border-gray-100 dark:border-gray-800">
                    <td className="py-2">{new Date(r.recorded_at).toLocaleDateString('ja-JP')}</td>
                    <td className="text-right py-2">{r.rank ?? '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}

function KeywordTable({
  keywords,
  isLoading,
  appId,
  app,
  onShowHistory
}: {
  keywords: KeywordWithRanking[]
  isLoading: boolean
  appId: string
  app: App | null
  onShowHistory: (keyword: KeywordWithRanking) => void
}) {
  const topApps = useKeywordSearchResults(appId)
  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <p className="text-gray-500 dark:text-gray-400">読み込み中...</p>
      </div>
    )
  }

  if (keywords.length === 0) {
    return (
      <div className="flex items-center justify-center h-64">
        <p className="text-gray-500 dark:text-gray-400">キーワードが登録されていません</p>
      </div>
    )
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full">
        <thead>
          <tr className="border-b border-gray-200 dark:border-gray-700 text-left text-sm text-gray-500 dark:text-gray-400">
            <th className="pb-3 font-medium">Keyword</th>
            <th className="pb-3 font-medium">Store</th>
            <th className="pb-3 font-medium">Position</th>
          </tr>
        </thead>
        <tbody>
          {keywords.map((keyword) => (
            <tr key={keyword.id} className="border-b border-gray-100 dark:border-gray-800 hover:bg-gray-50 dark:hover:bg-gray-800">
              <td className="min-w-[220px] py-4 pr-3 align-top">
                <span className="font-medium">{keyword.keyword}</span>
                {app && <KeywordTopApps key={`${app.id}:${keyword.id}`} keyword={keyword.keyword} country={keyword.country} platform={app.platform} ownBundleId={app.bundle_id} results={topApps.results[keyword.id]} loading={topApps.loading} error={topApps.error} onRetry={topApps.retry} />}
              </td>
              <td className="py-4">
                <div className="flex items-center gap-2">
                  <CountryFlag country={keyword.country} />
                  <span className="text-sm text-gray-500 dark:text-gray-400">{keyword.country.toUpperCase()}</span>
                </div>
              </td>
              <td className="py-4">
                <div className="flex items-center">
                  <RankBadge rank={keyword.latestRank} />
                  <ChartIcon onClick={() => onShowHistory(keyword)} />
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function HomeContent() {
  const { apps, isLoading: appsLoading, error: appsError, refetch } = useApps()
  const { selectedApp, setSelectedApp } = useSelectedApp(apps, appsLoading)
  const { keywords, isLoading: keywordsLoading } = useKeywords(selectedApp?.id || '')
  const { rankings, isLoading: rankingsLoading, fetchHistory, clearHistory } = useRankingHistory()
  const { user } = useAuth()
  const isPro = user?.is_pro ?? false
  const upgradeModal = useUpgradeModal()
  const searchParams = useSearchParams()
  const isNewUser = searchParams.get('new') === '1'
  const isJustUpgraded = searchParams.get('upgraded') === '1'

  const [modalKeyword, setModalKeyword] = useState<KeywordWithRanking | null>(null)
  const [showAddModal, setShowAddModal] = useState(false)
  const [isAddingApp, setIsAddingApp] = useState(false)
  const [showOnboarding, setShowOnboarding] = useState(false)
  const [showUpgradedBanner, setShowUpgradedBanner] = useState(isJustUpgraded)

  useEffect(() => {
    if (!appsLoading && user) {
      setShowOnboarding(isNewUser || shouldShowOnboarding(user.created_at, apps.length))
    }
  }, [appsLoading, user, apps.length, isNewUser])

  const handleShowHistory = (keyword: KeywordWithRanking) => {
    setModalKeyword(keyword)
    if (selectedApp) {
      fetchHistory(selectedApp.id, keyword.id)
    }
  }

  const handleCloseModal = () => {
    setModalKeyword(null)
    clearHistory()
  }

  const handleAddApp = async (data: CreateAppRequest) => {
    setIsAddingApp(true)
    try {
      await createApp(data)
      setShowAddModal(false)
      refetch()
    } catch (e) {
      if (e instanceof Error && e.message.includes('402')) {
        setShowAddModal(false)
        upgradeModal.open('app_limit')
      } else {
        alert('アプリの追加に失敗しました')
      }
    } finally {
      setIsAddingApp(false)
    }
  }

  const handleDeleteApp = async (app: App) => {
    if (!confirm(`「${app.name}」を削除しますか？`)) return
    try {
      await deleteApp(app.id)
      if (selectedApp?.id === app.id) {
        setSelectedApp(apps.find(a => a.id !== app.id) || null)
      }
      refetch()
    } catch (e) {
      alert('アプリの削除に失敗しました')
    }
  }

  if (appsLoading) {
    return (
      <div className="flex items-center justify-center h-screen">
        <p className="text-gray-600 dark:text-gray-400">読み込み中...</p>
      </div>
    )
  }

  if (appsError) {
    return (
      <div className="flex items-center justify-center h-screen">
        <p className="text-red-600 dark:text-red-400">エラー: {appsError.message}</p>
      </div>
    )
  }

  if (apps.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-screen gap-4">
        <p className="text-gray-600 dark:text-gray-400">アプリが登録されていません</p>
        <button
          onClick={() => setShowAddModal(true)}
          className="px-4 py-2 bg-blue-600 dark:bg-blue-500 text-white rounded-lg hover:bg-blue-700"
        >
          アプリを追加
        </button>
        <AddAppModal
          isOpen={showAddModal}
          onClose={() => setShowAddModal(false)}
          onSubmit={handleAddApp}
          isSubmitting={isAddingApp}
        />
      </div>
    )
  }

  return (
    <div className="flex flex-col sm:flex-row h-[calc(100vh-73px)] -mx-4 -mt-6">
      <AppSidebar
        apps={apps}
        selectedApp={selectedApp}
        onSelectApp={setSelectedApp}
        onAddApp={() => {
          // Pattern D: Free users can register only 1 app
          if (!isPro && apps.length >= 1) {
            upgradeModal.open('app_limit')
            return
          }
          setShowAddModal(true)
        }}
        onDeleteApp={handleDeleteApp}
      />
      <div className="min-w-0 flex-1 overflow-y-auto">
        <div className="p-6">
          {showUpgradedBanner && (
            <div className="mb-4 bg-gradient-to-r from-blue-600 to-purple-600 rounded-xl p-4 flex items-center justify-between text-white">
              <div>
                <p className="font-bold text-sm">✦ Proプランへようこそ！</p>
                <p className="text-xs opacity-80 mt-0.5">競合逆引き・無制限キーワード・CSVエクスポートが使えるようになりました</p>
              </div>
              <button
                onClick={() => setShowUpgradedBanner(false)}
                className="text-white/60 hover:text-white text-lg leading-none ml-4 flex-shrink-0"
              >
                ×
              </button>
            </div>
          )}
          <div className="flex items-center justify-between mb-6">
            <div>
              <h1 className="text-xl font-bold">{selectedApp?.name}</h1>
              <p className="text-sm text-gray-500 dark:text-gray-400">{selectedApp?.bundle_id}</p>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-sm text-gray-500 dark:text-gray-400">
                {keywords.length} keywords
              </span>
            </div>
          </div>
          <KeywordTable
            keywords={keywords}
            isLoading={keywordsLoading}
            appId={selectedApp?.id || ''}
            app={selectedApp}
            onShowHistory={handleShowHistory}
          />
        </div>
      </div>

      <RankingModal
        isOpen={modalKeyword !== null}
        onClose={handleCloseModal}
        keyword={modalKeyword?.keyword || ''}
        rankings={rankings}
        isLoading={rankingsLoading}
      />

      <AddAppModal
        isOpen={showAddModal}
        onClose={() => setShowAddModal(false)}
        onSubmit={handleAddApp}
        isSubmitting={isAddingApp}
      />

      {/* Pattern D: triggered when Free user tries to register 2nd app */}
      <UpgradeModal
        isOpen={upgradeModal.isOpen}
        onClose={upgradeModal.close}
        subhead="複数のアプリをまとめて管理する / Proプランならアプリを無制限に登録できます"
      />

      {showOnboarding && user && (
        <OnboardingFlow
          userCreatedAt={user.created_at}
          appsCount={apps.length}
          forceShow={isNewUser}
          onComplete={(newApp) => {
            setShowOnboarding(false)
            refetch()
          }}
          onDismiss={() => setShowOnboarding(false)}
          onUpgradeClick={user.is_pro ? undefined : () => {
            setShowOnboarding(false)
            upgradeModal.open('onboarding')
          }}
        />
      )}
    </div>
  )
}

export default function Home() {
  return (
    <Suspense fallback={<div className="flex items-center justify-center h-screen"><p className="text-gray-600 dark:text-gray-400">読み込み中...</p></div>}>
      <HomeContent />
    </Suspense>
  )
}

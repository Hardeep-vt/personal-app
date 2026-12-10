// Bottom bar: Health, Capture and Life (see src/components/common/sections.js).
// Health and Life have parts, switched with the bar just above the bottom bar or
// by swiping sideways. Flashcards and Calendar are switched off but kept intact:
// search this file for "DISABLED" to bring one back.
import { useState, useCallback, useEffect } from 'react'
import { AuthProvider } from './context/AuthContext'
import { handleWhoopCallback } from './services/whoop'
import { useAuth } from './context/useAuth'
import HealthTab from './components/health/HealthTab'
import LifeTab from './components/life/LifeTab'
// DISABLED (Calendar): import CalendarTab from './components/calendar/CalendarTab'
// DISABLED (Flashcards): import FlashcardsTab from './components/flashcards/FlashcardsTab'
import CaptureTab from './components/capture/CaptureTab'
import SubNav from './components/common/SubNav'
import { SECTIONS, SUB_TABS, DEFAULT_SUB } from './components/common/sections'
import usePullToRefresh from './hooks/usePullToRefresh'
import useSwipeTabs from './hooks/useSwipeTabs'

const LIFE_SUB_KEY = 'life_sub_tab'

function AppInner() {
  const { status, signIn, signOut, error, sandboxMode, toggleSandbox, returning } = useAuth()
  // Land on Health > Today: the daily dashboard is the point of opening the app.
  // The exception is a link ending in #capture (the Action-button shortcut), or a
  // capture still being reviewed, which open straight on Capture.
  const [activeTab, setActiveTab] = useState(() => (
    window.location.hash === '#capture' || localStorage.getItem('capture_session_v1') ? 'capture' : 'health'
  ))
  // Health always opens on Today; Life remembers where you were.
  const [subTabs, setSubTabs] = useState(() => ({
    health: DEFAULT_SUB.health,
    life: SUB_TABS.life.some(t => t.id === localStorage.getItem(LIFE_SUB_KEY)) ? localStorage.getItem(LIFE_SUB_KEY) : DEFAULT_SUB.life,
  }))

  const setSub = useCallback((section, id) => {
    setSubTabs(prev => ({ ...prev, [section]: id }))
    if (section === 'life') localStorage.setItem(LIFE_SUB_KEY, id)
  }, [])

  // Lets one tab open another, e.g. the Today dashboard opening Food.
  const goTo = useCallback((section, sub) => {
    setActiveTab(section)
    if (sub) setSub(section, sub)
  }, [setSub])

  // Handle the redirect back from Whoop's sign-in.
  useEffect(() => {
    if (window.location.search.includes('code=')) {
      handleWhoopCallback().then(ok => {
        if (ok) goTo('health', 'exercise')
      })
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const subs = SUB_TABS[activeTab]
  const activeSub = subTabs[activeTab]
  const step = useCallback(dir => {
    if (!subs) return
    const i = subs.findIndex(t => t.id === activeSub)
    const next = subs[i + dir]
    if (next) setSub(activeTab, next.id)
  }, [subs, activeSub, activeTab, setSub])
  const swipe = useSwipeTabs(() => step(-1), () => step(1))

  const [refreshKey, setRefreshKey] = useState(0)
  const [refreshing, setRefreshing] = useState(false)
  // DISABLED (Calendar):
  // const [calendarJumpDate, setCalendarJumpDate] = useState(null)
  // const jumpToCalendar = useCallback((date) => {
  //   setCalendarJumpDate(date)
  //   setActiveTab('calendar')
  // }, [])

  const handleRefresh = useCallback(() => {
    setRefreshing(true)
    setRefreshKey(k => k + 1)
    setTimeout(() => setRefreshing(false), 600)
  }, [])

  usePullToRefresh(handleRefresh)

  if (status === 'loading') {
    return (
      <div className="flex flex-col items-center justify-center min-h-svh gap-3">
        <div className="w-8 h-8 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
        <p className="text-gray-400 text-sm">Connecting…</p>
      </div>
    )
  }

  if (status === 'unauthenticated') {
    return (
      <div className="flex flex-col items-center justify-center min-h-svh gap-6 px-6">
        <div className="text-center">
          <div className="text-5xl mb-4">{returning ? '💚' : '📋'}</div>
          <h1 className="text-2xl font-semibold text-white mb-2">MyApp</h1>
          <p className="text-gray-400 text-sm">
            {returning
              ? 'Welcome back — one tap to pick up where you left off.'
              : 'Your personal tracker for health and life'}
          </p>
        </div>
        {error && <p className="text-red-400 text-sm text-center max-w-xs">{error}</p>}
        <button
          onClick={signIn}
          className="flex items-center gap-3 bg-white text-gray-800 font-medium px-6 py-3 rounded-xl text-sm shadow-lg active:scale-95 transition-transform"
        >
          <img src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg" className="w-5 h-5" alt="" />
          {returning ? 'Reconnect' : 'Connect with Google'}
        </button>
        <p className="text-gray-600 text-xs text-center max-w-xs">
          Your data is stored only in your own Google Sheets. Voice captures you sort
          with Claude send their text to Anthropic; everything else stays with Google.
        </p>
      </div>
    )
  }

  const tabContent = {
    health: <HealthTab key={refreshKey} sub={subTabs.health} goTo={goTo} />,
    // DISABLED (Calendar): add back onJumpToCalendar={jumpToCalendar} to LifeTab below
    life: <LifeTab key={refreshKey} sub={subTabs.life} />,
    capture: <CaptureTab key={refreshKey} />,
    // DISABLED (Calendar): calendar: <CalendarTab key={refreshKey} jumpDate={calendarJumpDate} onJumpHandled={() => setCalendarJumpDate(null)} />,
    // DISABLED (Flashcards): flashcards: <FlashcardsTab key={refreshKey} />,
  }

  const activeSection = SECTIONS.find(s => s.id === activeTab)

  return (
    <div className="flex flex-col min-h-svh">
      <header className="flex items-center justify-between px-4 py-3 border-b border-gray-800">
        <div className="flex items-center gap-2.5">
          {/* DISABLED (drawer menu, replaced by the bottom tab bar):
          <button
            onClick={() => setMenuOpen(true)}
            aria-label="Open menu"
            className="text-gray-300 active:text-white text-xl leading-none -ml-1 px-1"
          >
            ☰
          </button>
          */}
          <span className="text-white font-semibold text-lg">
            {activeSection?.icon} {activeSection?.label}
          </span>
          {sandboxMode && (
            <span className="bg-amber-500/20 text-amber-400 text-[10px] font-semibold px-1.5 py-0.5 rounded">SANDBOX</span>
          )}
        </div>
        <div className="flex items-center gap-4">
          <button
            onClick={() => {
              if (window.confirm(sandboxMode
                ? 'Switch back to your live data?'
                : 'Switch to a separate sandbox spreadsheet for testing? Your live data will not be touched.')) {
                toggleSandbox()
              }
            }}
            className={`text-xs px-1.5 py-0.5 rounded ${sandboxMode ? 'text-amber-400' : 'text-gray-500 active:text-gray-300'}`}
          >
            {sandboxMode ? 'Use live data' : 'Sandbox'}
          </button>
          <button
            onClick={handleRefresh}
            className={`text-gray-400 active:text-white text-lg transition-transform ${refreshing ? 'animate-spin' : ''}`}
          >
            ↻
          </button>
          <button onClick={signOut} className="text-gray-500 text-xs active:text-gray-300">
            Sign out
          </button>
        </div>
      </header>

      {refreshing && (
        <div className="flex justify-center py-1">
          <div className="w-4 h-4 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
        </div>
      )}

      <main
        className={`flex-1 overflow-y-auto overscroll-contain ${subs ? 'pb-40' : 'pb-24'}`}
        onTouchStart={subs ? swipe.onTouchStart : undefined}
        onTouchEnd={subs ? swipe.onTouchEnd : undefined}
      >
        {tabContent[activeTab]}
      </main>

      <div className="fixed bottom-0 left-0 right-0 bg-gray-900 border-t border-gray-800 safe-area-inset-bottom z-40">
      {subs && <SubNav tabs={subs} active={activeSub} onChange={id => setSub(activeTab, id)} />}
      <nav className="flex">
        {SECTIONS.map(section => (
          <button
            key={section.id}
            onClick={() => setActiveTab(section.id)}
            className={`flex-1 flex flex-col items-center gap-1 py-3 text-sm transition-colors ${
              activeTab === section.id ? 'text-indigo-400' : 'text-gray-500'
            }`}
          >
            <span className="text-3xl leading-none">{section.icon}</span>
            <span>{section.label}</span>
          </button>
        ))}
      </nav>
      </div>

      {/* DISABLED (drawer menu, replaced by the bottom tab bar):
      {menuOpen && (
        <div className="fixed inset-0 z-50 flex">
          <div
            onClick={() => setMenuOpen(false)}
            className="absolute inset-0 bg-black/60"
          />
          <nav className="relative w-64 max-w-[75vw] bg-gray-900 border-r border-gray-800 flex flex-col py-4 safe-area-inset-bottom">
            <div className="flex items-center justify-between px-4 pb-3 mb-2 border-b border-gray-800">
              <span className="text-white font-semibold">MyApp</span>
              <button
                onClick={() => setMenuOpen(false)}
                aria-label="Close menu"
                className="text-gray-500 active:text-white text-lg leading-none px-1"
              >
                ✕
              </button>
            </div>
            {SECTIONS.map(section => (
              <button
                key={section.id}
                onClick={() => { setActiveTab(section.id); setMenuOpen(false) }}
                className={`flex items-center gap-3 px-4 py-3.5 text-left transition-colors ${
                  activeTab === section.id
                    ? 'text-indigo-400 bg-indigo-500/10 border-l-2 border-indigo-400'
                    : 'text-gray-400 active:text-white border-l-2 border-transparent'
                }`}
              >
                <span className="text-2xl leading-none">{section.icon}</span>
                <span className="text-sm font-medium">{section.label}</span>
              </button>
            ))}
          </nav>
        </div>
      )}
      */}
    </div>
  )
}

export default function App() {
  return (
    <AuthProvider>
      <AppInner />
    </AuthProvider>
  )
}

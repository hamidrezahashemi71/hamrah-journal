import { lazy, Suspense, useCallback, useEffect, useState } from 'react'

import { localDay } from '../../shared/time.ts'
import { listAccounts } from '../features/accounts/api.ts'
import { AccountsPage } from '../features/accounts/AccountsPage.tsx'
import { ArchivedPage } from '../features/accounts/ArchivedPage.tsx'
import { CalculatorRequests } from '../features/calculator/calculatorRequests.ts'
import { CardClipboardContext, useCardClipboardState } from '../features/cards/copy/cardClipboard.ts'
import { DayRulesProvider } from '../features/day-rules/DayRulesProvider.tsx'
import { MoodGateBanner } from '../features/day-rules/MoodGateBanner.tsx'
import { MonthPage } from '../features/journal/MonthPage.tsx'
import { RemindersProvider } from '../features/reminders/RemindersProvider.tsx'
import { SettingsListsProvider } from '../features/settings/SettingsListsProvider.tsx'
import { SettingsCategories } from '../features/settings/SettingsCategories.tsx'
import { StatsPage } from '../features/stats/StatsPage.tsx'
import { CompletionPage } from '../features/completion/CompletionPage.tsx'
import { LessonFormHost } from '../features/lessons/LessonFormHost.tsx'
import { AfterResultHost } from '../features/after-result/AfterResultHost.tsx'
import { TipsProvider } from '../features/tips/TipsProvider.tsx'
import { LessonsPage } from '../features/lessons/LessonsPage.tsx'
import { SearchPage, useSearchChord } from '../features/search/index.ts'
import { ColumnStrips, DayColumnsContext, useDayColumnsState } from '../features/side-column/index.ts'
import { TerminalPage } from '../features/terminal/TerminalPage.tsx'
import { SIM_WORDS } from '../features/sim/locale/index.ts'
import { isSim } from '../features/sim/simClock.ts'
import { TransportBar } from '../features/sim/TransportBar.tsx'
import { SimShell } from '../features/sim-switch/SimShell.tsx'
import { SimEngineContext, useSimEngineState } from '../features/sim-switch/useSimEngine.ts'
import { Button, ToastProvider, Toolbar, ToolbarBackContext, ToolbarEndContext } from '../design/index.ts'
import { COMMON_WORDS } from '../design/locale/index.ts'
import { APP_WORDS } from './locale/index.ts'
import { useWords } from './locale/useWords.ts'
import { BACK, BACK_TO_ACCOUNTS } from './BackButton.tsx'
import { land, readLastAccount, writeLastAccount } from './landing.ts'
import { Preferences } from './Preferences.tsx'
import { Sidebar } from './sidebar/Sidebar.tsx'
import { usePhoneWidth } from './sidebar/usePhoneWidth.ts'
import { readSidebarShown, writeSidebarShown } from './sidebar/sidebarShown.ts'
import { routeToHash } from './routes.ts'
import { navigateReplacing, useRoute } from './useRoute.ts'
import styles from './App.module.css'

/**
 * The development app's icon gallery (ICON-1, D-1049), loaded only there: in his journal's build `import.meta.env.DEV`
 * is `false`, this is `null`, and the page is not in the bundle (`routes-dev.test.ts` holds the one import).
 */
const IconGallery = import.meta.env.DEV ? lazy(() => import('../dev/IconGallery.tsx')) : null

/**
 * The preferences, filled into every toolbar's slot from here (13b). Hoisted so it is not a new element on
 * every render, and written once so no screen decides for itself whether to offer them.
 */
const PREFERENCES = <Preferences />

/**
 * **His journal's window holds the simulator too** (SIM-3 item 1, D-750): «کار | شبیه‌ساز» chooses which one it shows.
 * The simulator's own page — the one framed inside it — is a journal and nothing more, so it gets no switch.
 */
export function App() {
  // One toast stack for the window (UX-6B, D-818) — the simulator's band included.
  return <ToastProvider>{isSim() ? <Journal /> : <WindowWithSimulator />}</ToastProvider>
}

function WindowWithSimulator() {
  const engine = useSimEngineState()
  return (
    <SimEngineContext value={engine}>
      {/* The simulator replaces his journal on screen rather than covering it: nothing of his reacts to its keys. */}
      {engine.mode === 'sim' ? <SimShell /> : <Journal />}
    </SimEngineContext>
  )
}

/**
 * The whole app is a handful of routes (`#/terminal` since day 16, `#/settings` since SET-1 — by category, backups among
 * them, since UX-6B). Rendering is a plain match on the parsed route — no route
 * table, no nested layouts, because there is nothing here that needs them.
 */
function Journal() {
  const route = useRoute()
  /** Presses of the sidebar's calculator item: `MonthPage` opens it over the journal it owns (D-367). */
  const [calculatorRequests, setCalculatorRequests] = useState(0)
  /** Whether the sidebar is shown — his choice, remembered (UX-3 item 5, D-438). It moves even if the browser refuses to store it. */
  const [sidebarShown, setSidebarShown] = useState(() => readSidebarShown(() => window.localStorage))
  /**
   * At phone width the sidebar is a drawer (WRAP-1 item 6): closed on every load and never remembered, and closed again
   * on every move — choosing an item is a move.
   */
  const phone = usePhoneWidth()
  const [drawerOpen, setDrawerOpen] = useState(false)
  const closeDrawer = useCallback(() => { setDrawerOpen(false) }, [])
  const hash = routeToHash(route)
  // The day page's three columns, as he chose them (COL-HIDE-1, D-1206): per window, the simulator's apart.
  const columns = useDayColumnsState({ active: route.name === 'month' && route.day !== null, sim: isSim(), phone })
  useEffect(() => { closeDrawer() }, [hash, closeDrawer])
  /** Restores so far: a restore replaces every account, so the sidebar's switcher reads them again. */
  const [restores, setRestores] = useState(0)
  /** The card waiting to be pasted (UX-4): held here, above the pages, so it survives a change of day, account or page. */
  const cardClipboard = useCardClipboardState()
  const words = useWords(APP_WORDS)
  const common = useWords(COMMON_WORDS)
  const sim = useWords(SIM_WORDS)
  useSearchChord() // Ctrl+K, from every page (SEARCH-1 D7, D-1177)

  // The tab says the app's name in the language in force (R7); `index.html` holds the English one until this runs.
  // The simulator's says so (SIM-1: «همراه — شبیه‌ساز»), so the two windows are never confused.
  const title = isSim() ? sim.windowTitle : words.title
  useEffect(() => {
    document.title = title
  }, [title])

  // The account on screen is the one an empty hash lands on next time (UX-1 item 4, D-365).
  const onAccount = route.name === 'month' ? route.accountId : null
  // Whose day rules every view shows (GREEN-2, D-666): the account on screen, else the one he was on last.
  const [lastAccount, setLastAccount] = useState(() => readLastAccount(() => window.localStorage))
  useEffect(() => {
    if (onAccount === null) return
    writeLastAccount(() => window.localStorage, onAccount)
    setLastAccount(onAccount)
  }, [onAccount])
  const rulesAccount = onAccount ?? lastAccount

  // An empty hash is not a destination. Send it to the account he used last — or the first not archived — at its
  // current month, or to the accounts screen when there is none; replacing the entry, so `#/` never becomes a place
  // the back button returns to. Only if it is empty still when the accounts answer (`land`, D-1183).
  useEffect(() => {
    const controller = new AbortController()
    void land({
      hash: () => window.location.hash,
      accounts: () => listAccounts(controller.signal),
      lastId: () => readLastAccount(() => window.localStorage),
      today: () => localDay(),
      left: controller.signal,
      go: navigateReplacing,
    })
    return () => { controller.abort() }
  }, [])

  return (
    // Every screen sits in one centred column, whatever the window's width (PHASE4 spec §3). One wrapper here
    // rather than a width on each page, so a fourth route cannot forget it.
    <ToolbarEndContext value={PREFERENCES}>
      {/* Every page but the journal starts its bar with the back icon (UX-10A item 5): the journal is where it leads. */}
      <ToolbarBackContext value={route.name === 'month' || route.name === 'played' ? null : route.name === 'archived' ? BACK_TO_ACCOUNTS : BACK}>
      <CalculatorRequests value={calculatorRequests}>
      <CardClipboardContext value={cardClipboard}>
      {/* The setups and AI sources, read once for every page that names one (SET-1) — and again after a restore. */}
      <SettingsListsProvider journal={restores}>
      {/* His open #note reminders, for the sidebar, a note's bell and the browser's notification (FIELD-1C). */}
      <RemindersProvider journal={restores}>
      {/* Today's day rules — Q1's gate and G8's veil — for every view (GREEN-2, D-666). */}
      <DayRulesProvider accountId={rulesAccount}>
      {/* Today's tips of the mentor, for the day page's slots and its side column (MENTOR-1B) — the rules' account. */}
      <TipsProvider accountId={rulesAccount}>
      {/* The one lesson form — the library's, a card's «تبدیل به درس» and a review answer's (MENTOR-1A, D-918). */}
      <LessonFormHost>
      {/* The questions after a result (HOUG-1, D-1024): today's pending, asked by itself over nothing else, on every page. */}
      <AfterResultHost accountId={rulesAccount}>
      <DayColumnsContext value={columns.value}>
      <div className={styles.shell}>
      <Sidebar
        route={route}
        // At phone width it is a drawer that starts closed and is never remembered (WRAP-1 item 6); on a desktop, as before.
        open={phone ? drawerOpen : sidebarShown}
        onToggle={() => {
          if (phone) return void setDrawerOpen(!drawerOpen)
          writeSidebarShown(() => window.localStorage, !sidebarShown)
          setSidebarShown(!sidebarShown)
        }}
        drawer={{ phone, onClose: closeDrawer }}
        journal={restores}
        onOpenCalculator={() => { setCalculatorRequests((count) => count + 1) }}
      />
      <div className={styles.column} data-column {...columns.column}>
        {/* The simulator's clock and controls (SIM-1), at the head of every view — on the simulator's page only. */}
        {isSim() ? <TransportBar /> : null}
        {route.name === 'month' ? (
          <MonthPage accountId={route.accountId} month={route.month} day={route.day} />
        ) : route.name === 'played' ? (
          // The hidden day before its clock has come (SIM-3d, D-759): nothing of it is drawn, so no date can flash.
          <div className={styles.page} aria-busy="true" data-date-veiled />
        ) : route.name === 'terminal' ? (
          <TerminalPage accountId={route.accountId} row={route.row} />
        ) : route.name === 'stats' ? (
          <StatsPage accountId={route.accountId} />
        ) : route.name === 'complete' ? (
          <CompletionPage accountId={route.accountId} from={route.from} to={route.to} />
        ) : route.name === 'lessons' ? (
          <LessonsPage lesson={route.lesson ?? null} />
        ) : route.name === 'search' ? (
          <SearchPage accountId={route.accountId ?? rulesAccount} q={route.q} />
        ) : route.name === 'archived' ? (
          <ArchivedPage />
        ) : route.name === 'dev-icons' && IconGallery !== null ? (
          <Suspense fallback={null}><IconGallery /></Suspense>
        ) : route.name === 'settings' ? (
          <SettingsCategories category={route.category} accountId={route.accountId} onRestored={() => { setRestores((count) => count + 1) }} />
        ) : route.name === 'unknown' ? (
          <div className={styles.page}>
            <Toolbar title={words.notFound.title} />
            <div className={styles.body}>
              <p className={styles.muted}>{words.notFound.body}</p>
              <Button variant="secondary" onClick={() => { window.location.hash = '#/accounts' }}>
                {common.backToAccounts}
              </Button>
            </div>
          </div>
        ) : (
          <AccountsPage />
        )}
        {/* Q1's banner (GREEN-2, D-665): last in the column and stuck to the window's foot — so nothing above it moves. */}
        <MoodGateBanner accountId={rulesAccount} />
      </div>
      </div>
      <ColumnStrips edges={columns.edges} />
      </DayColumnsContext>
      </AfterResultHost>
      </LessonFormHost>
      </TipsProvider>
      </DayRulesProvider>
      </RemindersProvider>
      </SettingsListsProvider>
      </CardClipboardContext>
      </CalculatorRequests>
      </ToolbarBackContext>
    </ToolbarEndContext>
  )
}

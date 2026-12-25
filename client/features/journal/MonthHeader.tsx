import { useState, type ReactNode, type Ref } from 'react'

import type { Reconciliation } from '../../../shared/reconcile/reconcile.ts'
import type { Account } from '../../../shared/schemas/account.ts'

import { useWords } from '../../app/locale/useWords.ts'
import { Icon } from '../../design/icons/index.ts'
import { Arrow, Button, Money } from '../../design/index.ts'
import type { Resource } from '../../app/useResource.ts'
import { useDayContext } from '../day-context/useDayContext.ts'
import { useBalanceVeil } from '../day-rules/dayRules.ts'
import { DayStatus } from '../day-status/DayStatus.tsx'
import { dayStatusFacts } from '../day-status/summary.ts'
import { usePauseLine } from '../day-pause/index.ts'
import { useDayGuard } from '../live-guard/dayGuard.tsx'
import { ReconcileBadge } from '../reconcile/ReconcileBadge.tsx'
import type { MonthView } from './api.ts'
import { readBalanceShown, writeBalanceShown } from './balanceShown.ts'
import { jalaliMonthRange } from './jalali.ts'
import { JOURNAL_WORDS } from './locale/index.ts'
import { monthLabel } from './month.ts'
import { HeaderCalls } from './HeaderCalls.tsx'
import { HeatmapButton } from './heatmap/HeatmapButton.tsx'
import { changeTone, signedPercent } from '../../../shared/percent.ts'
import type { NewsDay } from '../../../shared/news/news-days.ts'
import { NewsPlan } from '../news-day/NewsPlan.tsx'
import { EdgeHealthLine } from '../edge-health/EdgeHealthLine.tsx'
import { localDay } from '../../../shared/time.ts'
import { useTicking } from '../news-day/useTicking.ts'
import { ChallengeLine } from '../prop-challenge/ChallengeLine.tsx'
import { SessionsStrip } from '../sessions/SessionsStrip.tsx'
import { WaitStrip } from '../wait/WaitStrip.tsx'
import { useDateVeil } from '../sim/dateVeil.ts'
import { SIM_WORDS } from '../sim/locale/index.ts'
import { ColumnHead, useSideColumnFits } from '../side-column/index.ts'
import styles from './MonthHeader.module.css'

/**
 * The month and the account balance. Moved out of `MonthPage` on 11c″ — unchanged — when the
 * open-plans strip would have taken that file further past the ~250-line rule.
 *
 * **It sticks** (day 17 §1): the balance and the month row stay on screen down a long day, which is when the
 * number he is trading against matters most.
 *
 * **Five fixed rows, always present** (BUG-2, D-569; FIELD-1F, D-614): the month, «ساختار روز» with «حال و هوا», the two
 * histories' line, the balance tile, «برنامهٔ خبر». No
 * row's place or height follows what the day holds — the calendar under it never moves — save the news strip opened
 * and a call's reason line while he types it, both his own doing. The broker-clock notice is the day panel's since.
 *
 * **Inside «وضعیت روز»** (UX-6A item 1, D-809): every row under the month — and the guard's strip, handed in by
 * `MonthPage` — is one accordion. Open, the rows are as above; folded, the header is the month and one line of three
 * facts (`dayStatusFacts`), each from the same read the open rows use.
 *
 * It takes a `ref` so `MonthPage` can measure how tall it is and park the day's own sticky controls directly beneath
 * it (§4).
 */
interface MonthHeaderProps {
  month: string
  /** The day the page is on — the selected tab, or today — whose context the header shows and sets (CTX-1). */
  day: string
  view: Resource<MonthView>
  /** The balance against MetaTrader's (23B-2), with the account its "sync what's missing" acts on — null until it loads. */
  reconciliation: Resource<Reconciliation>
  account: Account | null
  onSynced: () => void
  currency: string
  onShiftMonth: (delta: number) => void
  onToday: () => void
  /** The day's news (WRAP-2): «برنامهٔ خبر» under the tile — its plan, or a muted line saying why there is none (BUG-2). */
  news?: NewsDay | undefined
  /** The guard's strip for the day (`AlertStrip`), under the news row inside «وضعیت روز» (D-809). */
  strip?: ReactNode
  /** «وضعیت روز» open or folded — the page's, since it decides what sticks (D-809). */
  status: { readonly open: boolean; readonly onOpenChange: (open: boolean) => void }
  /** Measured by `MonthPage`, so the day's controls know where the header ends (§4). */
  ref?: Ref<HTMLElement>
}

/** What a hidden figure reads as (FIELD-1A item 4): the same in both languages, and no hint of its length. */
const HIDDEN = '••••'

export function MonthHeader({ month, day, view, reconciliation, account, onSynced, currency, onShiftMonth, onToday, news, strip, status, ref }: MonthHeaderProps) {
  const words = useWords(JOURNAL_WORDS).header
  const performance = view.data?.performance ?? null
  // The eye (D-576): this browser's choice, shown unless it said otherwise. The badge and the news row are not figures.
  const [stored, setStored] = useState(() => readBalanceShown(() => window.localStorage))
  // G8 (D-667): on a day the balance is off — his switch, or a prop account's default — it is hidden whatever this
  // browser chose, and the eye is a look for this session alone, each one counted for the day review.
  const veil = useBalanceVeil(account?.id ?? null)
  const shown = veil.off ? veil.revealed : stored
  const toggleShown = (): void => {
    if (veil.off) return void (veil.revealed ? veil.hide() : veil.reveal())
    writeBalanceShown(() => window.localStorage, !stored)
    setStored(!stored)
  }
  // The sessions (FIELD-3, D-636): beside the day when the side column is drawn, else a row of their own under the calls.
  const { fits: sideColumn } = useSideColumnFits()
  /** The month, or null while a random day's date is veiled. */
  const dated = useDateVeil() === null ? month : null
  const sim = useWords(SIM_WORDS)
  // The folded line's three facts (D-809): the calls read once here for it and for the context row; «فردا» from the
  // day's one guard read, today's and this account's alone; the news by the same 15 s clock as the news row.
  const calls = useDayContext(account?.id, day)
  const guard = useDayGuard()
  const watched = guard?.live === true ? (guard.alerts.data?.guard ?? null) : null
  const survive = watched?.state === 'watching' && watched.account_id === account?.id ? (watched.survive ?? null) : null
  const nowMs = useTicking()
  const pause = usePauseLine(guard?.live === true ? (account?.id ?? null) : null) // today's only, as the strip's row
  const facts = dayStatusFacts({ calls: calls.data?.rows ?? null, symbols: calls.data?.symbols ?? [], survive, news, nowMs, pause })

  return (
    <header className={styles.header} ref={ref} data-sticky-bar>
      <div className={styles.monthNav}>
        {/* The arrows point the way the screen runs: the earlier month is at the start edge (13a, spec Part E). */}
        <Button variant="ghost" size="sm" aria-label={words.previousMonth} disabled={dated === null} onClick={() => { onShiftMonth(-1) }}>
          <Arrow towards="start" />
        </Button>
        {/* A random day in the simulator (SIM-3d, D-759): no month to name, and no other month or «امروز» to go to. */}
        {dated === null ? <h2 className={styles.month} data-played-month>{sim.playedDay}</h2> : <h2 className={styles.month}>
          {monthLabel(month)}
          {/*
            Jalali as a second label, never the structure — the month is still a Gregorian query (PHASE3 §11).
            Persian words with Latin digits, so the calendars tell themselves apart by script (D-161).
          */}
          <span className={styles.jalali}>
            {' · '}
            <bdi dir="rtl" lang="fa">
              {jalaliMonthRange(month)}
            </bdi>
          </span>
        </h2>}
        <Button variant="ghost" size="sm" aria-label={words.nextMonth} disabled={dated === null} onClick={() => { onShiftMonth(1) }}>
          <Arrow towards="end" />
        </Button>
        <Button variant="ghost" size="sm" disabled={dated === null} onClick={onToday}>
          {words.today}
        </Button>
        {/* «نقشهٔ عملکرد» (HEATMAP-1, D-1233): one press above the calendar; shut while a random day's date is hidden. */}
        <HeatmapButton accountId={dated === null ? null : (account?.id ?? null)} day={day} money={shown ? 'shown' : 'hidden'} />
        {/* The day column's own control, at the row's end (COL-HIDE-1, D-1206): it hides the day, the others take its width. */}
        <ColumnHead column="day" place="row" />
      </div>

      {/*
        The balance is derived on every read — nothing here is a stored total (D-003).

        Two fixes live in these few lines. The placeholder is inside `.balanceValue` so the
        header does not change height when the figure arrives: it was a 15px `…` replaced by a
        24px number, and every month change grew the header by ~9px and shifted the tabs and the
        whole list under the cursor.

        And `…` no longer means two things. `view.data === null` is true both while loading and
        after a failure, so a failed month read printed a patient ellipsis forever. The most
        important derived number in the app must not look like it is still thinking when it has
        actually given up.
      */}
      {/*
        «ساختار روز» and «حال و هوا» on a row of their own above the tile (CTX-1, BUG-2, FIELD-1F), and their histories'
        line under it: every size the calculator and the panel give is weighted by the context. Before the account has
        loaded, the two rows stand empty at their heights.
      */}
      <DayStatus facts={facts} open={status.open} onOpenChange={status.onOpenChange}><div className={styles.rows} data-sessions-row={sideColumn ? undefined : ''}>
      {account !== null ? <HeaderCalls accountId={account.id} day={day} calls={calls} /> : <><div className={styles.contextRow} data-header-row="context" /><div className={styles.historyRow} data-header-row="history" /></>}
      {/* The waiting list shares the sessions' reserved line, at its end (WAIT-1, D-791): no row of its own, nothing moves. */}
      {!sideColumn && <div className={styles.sessionsRow} data-header-row="sessions"><SessionsStrip /><WaitStrip /></div>}
      <div className={styles.balance} data-balance-tile>
        {/* The tile is titled with the account's name (HEADER-1, the owner's reference layout). */}
        <span className={styles.titleRow}>
          <span className={styles.balanceLabel} dir="auto">{account?.name ?? words.balance}</span>
          <button
            type="button"
            className={styles.eye}
            aria-pressed={!shown}
            aria-label={shown ? words.hideBalance : words.showBalance}
            title={shown ? words.hideBalance : words.showBalance}
            data-balance-eye
            onClick={toggleShown}
          >
            <EyeIcon open={shown} />
          </button>
        </span>
        <span className={styles.balanceRow}>
          <span className={styles.balanceValue}>
            {view.data !== null ? (
              shown ? <Money minor={view.data.balance_minor} currency={currency} currencyAs="symbol" /> : <span data-balance-hidden>{HIDDEN}</span>
            ) : view.error !== null ? (
              <span className={styles.unavailable}>{words.unavailable}</span>
            ) : (
              <span className={styles.muted}>…</span>
            )}
          </span>
          {performance !== null && performance.change_bp !== null && (
            <span className={`${styles.change} ${shown ? styles[changeTone(performance.change_bp)] : styles.plain} tabular`} dir="ltr" title={words.change} data-account-change>
              {shown ? signedPercent(performance.change_bp) : HIDDEN}
            </span>
          )}
        </span>
        {/*
          «شروع از» only. «از سقف» left the tile in FIELD-1F (owner's brief, D-611): display only — the month route still
          returns D-558's peak and drawdown, and rule 15c / w_dd never read them (they judge `drawdownOf`'s own peak).
        */}
        {performance !== null && account !== null && (
          <span className={styles.line} data-tile-start>
            {words.start} {shown ? <Money minor={account.initial_balance_minor} currency={currency} currencyAs="symbol" /> : HIDDEN}
          </span>
        )}
        {/* PROP-2 (D-677): the challenge, once he has set a phase — what is reached veiled with the balance (G8). */}
        <ChallengeLine challenge={view.data?.challenge ?? null} hidden={shown ? null : HIDDEN} />
        {account !== null && <ReconcileBadge reconciliation={reconciliation} account={account} onSynced={onSynced} />}
      </div>
      <div className={styles.newsRow}>
        <NewsPlan day={news} />
        {/* SIG-C (D-889): the declared candidate's newest week, today only — the last row, so nothing above it moves. */}
        {account !== null && day === localDay() && <EdgeHealthLine accountId={account.id} />}
      </div>
      </div>{strip}</DayStatus>
    </header>
  )
}

/**
 * The eye beside the tile's title (D-576): open while the figures show, struck through while they are hidden — the
 * pack's (ICON-1); `aria-hidden`, since the button is named for its press.
 */
function EyeIcon({ open }: { open: boolean }) {
  return <Icon name={open ? 'showTwin' : 'hideTwin'} size="glyph" />
}

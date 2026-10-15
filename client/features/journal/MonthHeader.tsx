import type { Ref } from 'react'

import type { Reconciliation } from '../../../shared/reconcile/reconcile.ts'
import type { Account } from '../../../shared/schemas/account.ts'

import { useWords } from '../../app/locale/useWords.ts'
import { Arrow, Button, Money } from '../../design/index.ts'
import type { Resource } from '../../app/useResource.ts'
import { ContextToggle } from '../day-context/ContextToggle.tsx'
import { ReconcileBadge } from '../reconcile/ReconcileBadge.tsx'
import type { MonthView } from './api.ts'
import { jalaliDayLabel, jalaliMonthRange } from './jalali.ts'
import { JOURNAL_WORDS } from './locale/index.ts'
import { monthLabel } from './month.ts'
import { changeTone, plainPercent, signedPercent } from './performance.ts'
import type { NewsDay } from '../../../shared/news/news-days.ts'
import { NewsPlan } from '../news-day/NewsPlan.tsx'
import styles from './MonthHeader.module.css'

/**
 * The month and the account balance. Moved out of `MonthPage` on 11c″ — unchanged — when the
 * open-plans strip would have taken that file further past the ~250-line rule.
 *
 * **It sticks** (day 17 §1): the balance and the month row stay on screen down a long day, which is when the
 * number he is trading against matters most.
 *
 * **Four fixed rows, always present** (BUG-2, D-569): the month, «کانتکست روز», the balance tile, «برنامهٔ خبر». No
 * row's place or height follows what the day holds — the calendar under it never moves — save the news strip opened
 * and a call's reason line while he types it, both his own doing. The broker-clock notice is the day panel's since.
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
  /** Measured by `MonthPage`, so the day's controls know where the header ends (§4). */
  ref?: Ref<HTMLElement>
}

export function MonthHeader({ month, day, view, reconciliation, account, onSynced, currency, onShiftMonth, onToday, news, ref }: MonthHeaderProps) {
  const words = useWords(JOURNAL_WORDS).header
  const performance = view.data?.performance ?? null

  return (
    <header className={styles.header} ref={ref} data-sticky-bar>
      <div className={styles.monthNav}>
        {/* The arrows point the way the screen runs: the earlier month is at the start edge (13a, spec Part E). */}
        <Button variant="ghost" size="sm" aria-label={words.previousMonth} onClick={() => { onShiftMonth(-1) }}>
          <Arrow towards="start" />
        </Button>
        <h2 className={styles.month}>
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
        </h2>
        <Button variant="ghost" size="sm" aria-label={words.nextMonth} onClick={() => { onShiftMonth(1) }}>
          <Arrow towards="end" />
        </Button>
        <Button variant="ghost" size="sm" onClick={onToday}>
          {words.today}
        </Button>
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
      {/* «کانتکست روز» on a row of its own above the tile (CTX-1, BUG-2): every size the calculator and the panel give is weighted by it. */}
      <div className={styles.contextRow}>{account !== null && <ContextToggle accountId={account.id} day={day} />}</div>
      <div className={styles.balance} data-balance-tile>
        {/* The tile is titled with the account's name (HEADER-1, the owner's reference layout). */}
        <span className={styles.balanceLabel} dir="auto">{account?.name ?? words.balance}</span>
        <span className={styles.balanceRow}>
          <span className={styles.balanceValue}>
            {view.data !== null ? (
              <Money minor={view.data.balance_minor} currency={currency} currencyAs="symbol" />
            ) : view.error !== null ? (
              <span className={styles.unavailable}>{words.unavailable}</span>
            ) : (
              <span className={styles.muted}>…</span>
            )}
          </span>
          {performance !== null && performance.change_bp !== null && (
            <span className={`${styles.change} ${styles[changeTone(performance.change_bp)]} tabular`} dir="ltr" title={words.change} data-account-change>
              {signedPercent(performance.change_bp)}
            </span>
          )}
        </span>
        {performance !== null && account !== null && (
          <>
            <span className={styles.line}>
              {words.start} <Money minor={account.initial_balance_minor} currency={currency} currencyAs="symbol" />
            </span>
            <span className={styles.line} title={words.peakOn(performance.peak_day, jalaliDayLabel(performance.peak_day))} data-account-drawdown>
              {words.fromPeak} <Money minor={performance.drawdown_minor} currency={currency} currencyAs="symbol" />
              {performance.drawdown_bp !== null && (
                <span className="tabular" dir="ltr">{' · '}{plainPercent(performance.drawdown_bp)}</span>
              )}
            </span>
          </>
        )}
        {account !== null && <ReconcileBadge reconciliation={reconciliation} account={account} onSynced={onSynced} />}
      </div>
      <div className={styles.newsRow}><NewsPlan day={news} /></div>
    </header>
  )
}

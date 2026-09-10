import { localDay } from '../../../shared/time.ts'
import { navigate } from '../../app/useRoute.ts'
import { useResource } from '../../app/useResource.ts'
import { Button, Money, Toolbar } from '../../design/index.ts'
import { DayTabs } from './DayTabs.tsx'
import { readAccount, readMonth } from './api.ts'
import { monthLabel, shiftMonth } from './month.ts'
import styles from './MonthPage.module.css'

/**
 * A month of the journal: the account and its derived balance, navigation between months, and a
 * tab per day.
 *
 * The panel below the tabs is day 6's — the card list. Today it states the day's count, which is
 * true, rather than a placeholder pretending to be the list.
 */
interface MonthPageProps {
  accountId: string
  month: string
  day: string | null
}

export function MonthPage({ accountId, month, day }: MonthPageProps) {
  const account = useResource((signal) => readAccount(accountId, signal), [accountId])
  const view = useResource((signal) => readMonth(accountId, month, signal), [accountId, month])

  // Derived during render, not copied into state by an effect
  // (`rerender-derived-state-no-effect`).
  const counts = new Map((view.data?.days ?? []).map((entry) => [entry.day, entry.count]))
  const today = localDay()
  const selectedCount = day === null ? null : (counts.get(day) ?? 0)
  const total = [...counts.values()].reduce((sum, count) => sum + count, 0)

  function goToMonth(delta: number): void {
    navigate({ name: 'month', accountId, month: shiftMonth(month, delta), day: null })
  }

  if (account.error !== null) {
    return (
      <div className={styles.page}>
        <Toolbar title="Not found" />
        <div className={styles.body}>
          <p className={styles.error} role="alert">
            {account.error}
          </p>
          <Button variant="secondary" onClick={() => { navigate({ name: 'accounts' }) }}>
            Back to accounts
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className={styles.page}>
      <Toolbar title={account.data?.name ?? '…'}>
        <Button variant="ghost" size="sm" onClick={() => { navigate({ name: 'accounts' }) }}>
          Accounts
        </Button>
      </Toolbar>

      <header className={styles.header}>
        <div className={styles.monthNav}>
          <Button variant="ghost" size="sm" aria-label="Previous month" onClick={() => { goToMonth(-1) }}>
            ←
          </Button>
          <h2 className={styles.month}>{monthLabel(month)}</h2>
          <Button variant="ghost" size="sm" aria-label="Next month" onClick={() => { goToMonth(1) }}>
            →
          </Button>
          <Button variant="ghost" size="sm" onClick={() => { navigate({ name: 'month', accountId, month: today.slice(0, 7), day: today }) }}>
            Today
          </Button>
        </div>

        {/* The balance is derived on every read — nothing here is a stored total (D-003). */}
        <div className={styles.balance}>
          <span className={styles.balanceLabel}>Balance</span>
          {view.data === null ? (
            <span className={styles.muted}>…</span>
          ) : (
            <span className={styles.balanceValue}>
              <Money minor={view.data.balance_minor} currency={account.data?.currency ?? 'USD'} />
            </span>
          )}
        </div>
      </header>

      <DayTabs
        month={month}
        counts={counts}
        selected={day}
        today={today}
        onSelect={(selected) => { navigate({ name: 'month', accountId, month, day: selected }) }}
      />

      <div className={styles.body}>
        {view.error !== null && (
          <p className={styles.error} role="alert">
            {view.error}{' '}
            <Button variant="ghost" size="sm" onClick={view.reload}>
              Try again
            </Button>
          </p>
        )}

        {day === null && !view.loading && (
          <p className={styles.muted}>
            {total === 0
              ? `Nothing logged in ${monthLabel(month)} yet. Pick a day to start.`
              : `${String(total)} cards this month. Pick a day.`}
          </p>
        )}

        {day !== null && (
          <p className={styles.muted}>
            {selectedCount === 0
              ? 'Nothing logged on this day yet.'
              : `${String(selectedCount)} card${selectedCount === 1 ? '' : 's'} on this day.`}
          </p>
        )}
      </div>
    </div>
  )
}

import { useWords } from '../../app/locale/useWords.ts'
import { Button, Money } from '../../design/index.ts'
import type { Resource } from '../../app/useResource.ts'
import type { MonthView } from './api.ts'
import { JOURNAL_WORDS } from './locale/index.ts'
import { monthLabel } from './month.ts'
import styles from './MonthHeader.module.css'

/**
 * The month and the account balance. Moved out of `MonthPage` on 11c″ — unchanged — when the
 * open-plans strip would have taken that file further past the ~250-line rule.
 */
interface MonthHeaderProps {
  month: string
  view: Resource<MonthView>
  currency: string
  onShiftMonth: (delta: number) => void
  onToday: () => void
}

export function MonthHeader({ month, view, currency, onShiftMonth, onToday }: MonthHeaderProps) {
  const words = useWords(JOURNAL_WORDS).header

  return (
    <header className={styles.header}>
      <div className={styles.monthNav}>
        <Button variant="ghost" size="sm" aria-label={words.previousMonth} onClick={() => { onShiftMonth(-1) }}>
          ←
        </Button>
        <h2 className={styles.month}>{monthLabel(month)}</h2>
        <Button variant="ghost" size="sm" aria-label={words.nextMonth} onClick={() => { onShiftMonth(1) }}>
          →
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
      <div className={styles.balance}>
        <span className={styles.balanceLabel}>{words.balance}</span>
        <span className={styles.balanceValue}>
          {view.data !== null ? (
            <Money minor={view.data.balance_minor} currency={currency} />
          ) : view.error !== null ? (
            <span className={styles.unavailable}>{words.unavailable}</span>
          ) : (
            <span className={styles.muted}>…</span>
          )}
        </span>
      </div>
    </header>
  )
}

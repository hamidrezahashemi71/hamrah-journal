import { dayNumber, daysOfMonth, shortDayLabel } from './month.ts'
import styles from './DayTabs.module.css'

/**
 * A tab for every calendar day of the month — not only the days with entries.
 *
 * The gaps are information in a journal: they are the days he did not log, and hiding them would
 * hide the thing worth noticing. So days with cards are bright and carry a count, empty days are
 * dim but still present and still selectable, and today is marked.
 *
 * It is a real tablist: arrow keys move between days, which matters because this is the control
 * used most often in the app.
 */
interface DayTabsProps {
  month: string
  counts: Map<string, number>
  selected: string | null
  today: string
  /**
   * The month's counts have not arrived yet.
   *
   * Without this, a month in flight was pixel-identical to a month with nothing in it: `counts` is
   * an empty Map either way, so every tab drew as a blank day and then quietly filled in. "I have
   * not logged anything this month" and "the page has not loaded" are very different statements,
   * and the tabs were making the first one on no evidence.
   */
  loading?: boolean
  onSelect: (day: string) => void
}

export function DayTabs({ month, counts, selected, today, loading = false, onSelect }: DayTabsProps) {
  const days = daysOfMonth(month)

  function handleKeyDown(event: React.KeyboardEvent<HTMLDivElement>): void {
    const offset = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
    if (offset === 0) return

    event.preventDefault()
    const current = selected === null ? -1 : days.indexOf(selected)
    const next = days[Math.min(Math.max(current + offset, 0), days.length - 1)]
    if (next !== undefined) onSelect(next)
  }

  /**
   * **Where Tab lands when no day is selected.**
   *
   * The roving tabindex gives the tab order to the selected day and takes it from every other —
   * which is correct, right up to the moment nothing is selected. `goToMonth` navigates with
   * `day: null`, so changing month left all 31 tabs at `tabIndex={-1}` and the container with no
   * tab stop of its own: focus could not get *into* the tablist, and the arrow keys are on the
   * container, so they could not rescue it either. The most-used control in the app became
   * unreachable by keyboard through its most ordinary route in.
   *
   * Falling back to the first tab restores the one stop the roving contract requires. Found by the
   * `web-design-guidelines` pass on day 9.
   */
  const fallbackIndex = selected === null ? 0 : -1

  return (
    <div
      className={loading ? `${styles.tabs} ${styles.loading}` : styles.tabs}
      role="tablist"
      aria-label="Days"
      // While the counts are in flight the strip says so rather than claiming every day is empty.
      aria-busy={loading}
      onKeyDown={handleKeyDown}
    >
      {days.map((day, index) => {
        const count = counts.get(day) ?? 0
        const isSelected = day === selected

        return (
          <button
            key={day}
            type="button"
            role="tab"
            aria-selected={isSelected}
            // "9 Sep, 1 card" — the label the row list already uses, and the right plural. The raw
            // ISO date read as digit soup, and every day announced "0 cards" or "1 cards".
            aria-label={`${shortDayLabel(day)}, ${count === 1 ? '1 card' : `${String(count)} cards`}`}
            // Exactly one tab stop: the selected day, or the first when none is selected.
            tabIndex={isSelected || index === fallbackIndex ? 0 : -1}
            className={[
              styles.tab,
              count > 0 ? styles.written : styles.blank,
              isSelected ? styles.selected : '',
              day === today ? styles.today : '',
            ]
              .filter(Boolean)
              .join(' ')}
            onClick={() => { onSelect(day) }}
          >
            <span className="tabular">{dayNumber(day)}</span>
            {count > 0 && <span className={styles.count}>{count}</span>}
          </button>
        )
      })}
    </div>
  )
}

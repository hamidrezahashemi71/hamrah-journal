import { dayNumber, daysOfMonth } from './month.ts'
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
  onSelect: (day: string) => void
}

export function DayTabs({ month, counts, selected, today, onSelect }: DayTabsProps) {
  const days = daysOfMonth(month)

  function handleKeyDown(event: React.KeyboardEvent<HTMLDivElement>): void {
    const offset = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
    if (offset === 0) return

    event.preventDefault()
    const current = selected === null ? -1 : days.indexOf(selected)
    const next = days[Math.min(Math.max(current + offset, 0), days.length - 1)]
    if (next !== undefined) onSelect(next)
  }

  return (
    <div className={styles.tabs} role="tablist" aria-label="Days" onKeyDown={handleKeyDown}>
      {days.map((day) => {
        const count = counts.get(day) ?? 0
        const isSelected = day === selected

        return (
          <button
            key={day}
            type="button"
            role="tab"
            aria-selected={isSelected}
            aria-label={`${day}, ${String(count)} cards`}
            // Only the selected tab is in the tab order; the arrow keys move within the set.
            tabIndex={isSelected ? 0 : -1}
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

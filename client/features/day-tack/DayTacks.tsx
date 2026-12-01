import { use, type CSSProperties, type ReactNode } from 'react'

import type { Card } from '../../../shared/schemas/card.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Tooltip } from '../../design/index.ts'
import { clockTime } from '../cards/index.ts'
import { GoToCardContext } from '../settled-link/index.ts'
import styles from './DayTacks.module.css'
import { DAY_TACK_WORDS } from './locale/index.ts'
import { TackToggle, type ChipOf } from './TackToggle.tsx'

/**
 * **The day's top: up to two rows that point at its tacked cards** (DAY-PIN-1, D-1118; his rulings of 2026-11-23 14:46) — in tack
 * order, above the list, whatever its order, its density or its filter; not sticky. **References, never cards**: one
 * `<li data-card-id>` per card stays true, so a row holds no words of the card but its one line, and a press on it goes to the
 * card where it stands — a child under its parent, unfolded, flashed, a filter hiding it cleared (D-626). Its tack lets it go.
 *
 * Nothing on a day with no tacked card: no heading, no height. `lineOf` is the list's: the one line that names a card.
 */
export function DayTacks({ cards, chipOf, lineOf }: { cards: readonly Card[]; chipOf: ChipOf; lineOf: (card: Card) => ReactNode }) {
  const words = useWords(DAY_TACK_WORDS)
  const goTo = use(GoToCardContext)
  if (cards.length === 0) return null
  return (
    <ul className={styles.tacks} aria-label={words.tacked} data-day-tacks>
      {cards.map((card) => {
        const chip = chipOf(card.kind)
        const row = (
          <>
            <time className={`${styles.time} tabular`} dateTime={card.occurred_at}>{clockTime(card.occurred_at)}</time>
            <bdi className={styles.kind} dir="auto" style={{ '--kind-accent': `var(--${chip.accent})` } as CSSProperties}>{chip.name}</bdi>
            <span className={styles.line}>{lineOf(card)}</span>
          </>
        )
        return (
          <li key={card.id} className={styles.row} data-day-tack-row={card.id}>
            <TackToggle card={card} chipOf={chipOf} />
            {goTo === null ? <span className={styles.go}>{row}</span> : (
              <Tooltip text={words.goTo}>
                <button type="button" className={styles.go} onClick={() => { goTo(card.id) }} data-day-tack-go>{row}</button>
              </Tooltip>
            )}
          </li>
        )
      })}
    </ul>
  )
}

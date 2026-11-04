import { useState } from 'react'

import type { Card } from '../../../shared/schemas/card.ts'
import { useWords } from '../../app/locale/useWords.ts'
import type { DayFilter } from '../card-filter/useCardFilter.ts'
import type { CardFolds } from '../cards/fold/useCardFolds.ts'
import { REVIEW_WORDS } from '../cards/kinds/trade/review/locale/index.ts'
import { clockTime } from '../cards/time.ts'
import { useGoToCard } from '../position-feed/useGoToCard.ts'
import { readOpen, writeOpen } from '../side-column/foldMemory.ts'
import { SideBox } from '../side-column/SideBox.tsx'
import { dayMistakesOf, type DayMistake } from './dayMistakes.ts'
import { MISTAKES_BOX_WORDS } from './locale/index.ts'
import styles from './MistakesBox.module.css'

/**
 * **«اشتباه‌های این روز» — the trades of the day shown that carry one of Holden's seven** (SMB7 item 4's reminder, the
 * owner's plan-mode ruling R4, D-928): the side column's first box, the day's useful tips directly under it. Drawn only
 * when a trade carries a core tag, so its presence is the alert; each tag large, in the caution tone with ⚠ and its
 * words (law 1 — never the loss red, no motion). A press on a row goes to its card, unfolded (`useGoToCard`).
 *
 * Built from the day read's cards, which `DaySideColumn` hands in: the box reads nothing of its own, so a drawn column
 * asks for nothing a narrow window does not (D-857). Folded, a ⚠ rail with the count, remembered per browser (§4).
 */
const STORAGE_KEY = 'hamrah.mistakesBox'

export function MistakesBox({ cards, folds, filter }: { cards: readonly Card[]; folds: CardFolds; filter: DayFilter }) {
  const words = useWords(MISTAKES_BOX_WORDS)
  const [open, setOpen] = useState(() => readOpen(STORAGE_KEY, () => window.localStorage))
  const goTo = useGoToCard(folds, filter)
  const rows = dayMistakesOf(cards)
  if (rows.length === 0) return null
  return (
    <SideBox marker="data-mistakes-box" title={words.title} closeLabel={words.close} railLabel={words.rail(rows.length)} open={open}
      onToggle={(next) => { writeOpen(STORAGE_KEY, () => window.localStorage, next); setOpen(next) }}
      railCount={<span className="tabular">{rows.length}</span>}
      railIcon={<svg className={styles.warn} viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3 2 21h20L12 3Z" /><path d="M12 10v5" /><path d="M12 18h.01" /></svg>}>
      <MistakeList rows={rows} onGo={goTo} />
    </SideBox>
  )
}

/** The box's body — what the markup test renders: one row per tagged trade, its time, side and symbol, its tags large. */
export function MistakeList({ rows, onGo }: { rows: readonly DayMistake[]; onGo: (cardId: string) => void }) {
  const words = useWords(MISTAKES_BOX_WORDS)
  const review = useWords(REVIEW_WORDS)
  return (
    <ul className={styles.list} data-mistakes-list>
      {rows.map((row) => {
        const time = clockTime(row.occurred_at)
        return (
          <li key={row.card_id} data-mistakes-row={row.card_id}>
            <button type="button" className={styles.go} title={words.goTo(time)} onClick={() => { onGo(row.card_id) }}>
              <span className={styles.trade}>
                <bdi dir="ltr" className="tabular">{time}</bdi>
                {row.direction !== null && <span>{words.side[row.direction]}</span>}
                {row.symbol !== null && <bdi dir="ltr">{row.symbol}</bdi>}
              </span>
              {row.tags.map((tag) => (
                <span key={tag} className={styles.tag} data-mistakes-tag={tag}>
                  <span aria-hidden="true">⚠</span> {review.mistake[tag]}
                </span>
              ))}
            </button>
          </li>
        )
      })}
    </ul>
  )
}

import { Fragment, useState } from 'react'

import { levelTimeline, type TimelineMove, type TimelineTrade } from '../../../../../../shared/level-moves/timeline.ts'
import type { StepTone } from '../../../../../../shared/level-moves/tone.ts'
import type { LevelKind } from '../../../../../../shared/schemas/level-move.ts'
import { useWords } from '../../../../../app/locale/useWords.ts'
import { historyItems, type HistoryItem } from './levelHistory.ts'
import { STOP_WORDS } from './locale/index.ts'
import styles from './StopLines.module.css'

/**
 * **A position's stop or target, step by step** (STOP-HIST-1, D-571), under the stop lines — open or closed alike.
 *
 * Compact, it shows the latest value alone, with its time and R; «همه» opens the whole list, oldest first:
 * `4145.541 ← 4148.284 (12:31) قفل +0.37R ← 4150.100 (13:05)`. Drawn only when the level moved at least once, or
 * the pair at close says a move went unrecorded.
 */
export function LevelHistory({ trade, moves, level, priceScale }: {
  trade: TimelineTrade
  moves: readonly TimelineMove[]
  level: LevelKind
  priceScale: number
}) {
  const words = useWords(STOP_WORDS)
  const [open, setOpen] = useState(false)
  const steps = levelTimeline({ trade, moves, level, priceScale })
  if (steps.length < 2) return null
  const items = historyItems(steps, level, priceScale, words)
  const latest = items.at(-1) as HistoryItem
  const shown = open ? items : [latest]

  return (
    <li className={styles.line} data-level-history={level} dir="auto">
      <span className={styles.label}>{words.history[level]}</span>
      <span className={styles.steps}>
        {shown.map((item, index) => (
          <Fragment key={index}>
            {index > 0 && <span className={styles.arrow} aria-hidden>{words.arrow}</span>}
            <Step item={item} />
          </Fragment>
        ))}
      </span>
      <button type="button" className={styles.more} aria-expanded={open} onClick={() => { setOpen(!open) }} data-level-history-toggle>
        {open ? words.less : words.all(items.length)}
      </button>
    </li>
  )
}

/** `stepTone`'s colours (D-621): away from the entry the muted red, a lock the green, the rest the label's ink. */
const TONE_CLASS: Readonly<Record<StepTone, string | undefined>> = {
  widened: styles.widened, locked: styles.locked, reduced: styles.label, plain: styles.label,
}

function Step({ item }: { item: HistoryItem }) {
  return (
    <span className={styles.step} data-level-step={item.gap ? 'gap' : 'move'}>
      <bdi dir="ltr">{item.price}</bdi>
      {item.time !== null && <span className={styles.label}>({item.gap ? item.time : <bdi dir="ltr">{item.time}</bdi>})</span>}
      {item.tag !== null && (
        <span className={TONE_CLASS[item.tag.tone]} data-level-tag={item.tag.tone}>
          {item.tag.label !== null && `${item.tag.label} `}<bdi dir="ltr">{item.tag.r}</bdi>
        </span>
      )}
    </span>
  )
}

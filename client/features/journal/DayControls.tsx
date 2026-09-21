import type { CSSProperties, Ref } from 'react'

import type { ReactNode } from 'react'

import type { CardKindId } from '../../../shared/card-kinds/types.ts'
import { FoldControls } from '../cards/fold/FoldControls.tsx'
import type { CardFolds } from '../cards/fold/useCardFolds.ts'
import { NewCardBar } from '../cards/NewCardBar.tsx'
import styles from './MonthPage.module.css'

/**
 * **The day's controls: start a card, and fold** (day 17 §4).
 *
 * At the top of the day's tab panel, sticking directly beneath the month header — `--sticky-offset` is that
 * header's measured height (`useStickyOffset`), because the header wraps. Inside the panel rather than inside the
 * header: this is the day's own content, and the picker is what makes that panel the day rather than a labelled box
 * (`e2e/day-tabs.spec.ts`).
 *
 * **The card is still filed at the END of the day.** The control moved to the top so that starting one does not mean
 * scrolling to the bottom; `sort_index` is unchanged. Where the control sits and where the card lands are different
 * things, and `e2e/day-header.spec.ts` asserts the second, not the first.
 */
interface DayControlsProps {
  folds: CardFolds
  /** Where `N` sends focus — the one picker on the page. */
  pickerRef: Ref<HTMLDivElement>
  disabled: boolean
  /** The month header's height in pixels, measured. */
  stickyOffset: number
  onPick: (kind: CardKindId) => void
  /**
   * The MetaTrader fill's control, or nothing (day 18). Passed in as a slot rather than rendered here,
   * so this bar stays a bar: it knows where its controls sit and not what they read from. The fill owns
   * a terminal read and an account binding, neither of which the day's layout has any business seeing.
   */
  fill?: ReactNode
}

export function DayControls({ folds, pickerRef, disabled, stickyOffset, onPick, fill }: DayControlsProps) {
  return (
    <div
      className={styles.dayControls}
      data-day-controls
      style={{ '--sticky-offset': `${String(stickyOffset)}px` } as CSSProperties}
    >
      <NewCardBar ref={pickerRef} variant="compact" disabled={disabled} onPick={onPick} />
      <FoldControls folds={folds} />
      {fill}
    </div>
  )
}

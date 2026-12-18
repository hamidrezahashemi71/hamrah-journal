import { useState, type CSSProperties, type ReactNode, type Ref } from 'react'

import type { CardKindId } from '../../../shared/card-kinds/types.ts'
import { FoldControls } from '../cards/fold/FoldControls.tsx'
import type { FastWayIn } from '../cards/index.ts'
import type { CardFolds } from '../cards/fold/useCardFolds.ts'
import { NewCardBar } from '../cards/NewCardBar.tsx'
import { CardOrderToggle } from '../cards/order/CardOrderToggle.tsx'
import { BarSlotProvider } from '../../design/index.ts'
import styles from './MonthPage.module.css'
import { useScrollPaddingBelow } from './useScrollPaddingBelow.ts'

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
  /** The kinds a pause shuts now, each with why (PAUSE-1, D-1124) — the picker draws them shut. */
  shut: ReadonlyMap<CardKindId, string>
  /** «پلن سریع»'s way in (FAST-PLAN-1, D-1213) — the picker's icon. */
  fast: FastWayIn
  /**
   * The day sync's control, or nothing (a slot since day 18; the sync's alone since SYNC-1). Passed in rather
   * than rendered here, so this bar stays a bar: it knows where its controls sit and not what they read from. The
   * sync owns a terminal read and an account binding, neither of which the day's layout has any business seeing.
   *
   * A panel the slot's controls open goes **below** the bar, through `BelowBar`, not inside it (UX-1, D-369): the
   * bar stays one line tall however tall the preview is, and the cards stay reachable.
   */
  sync?: ReactNode
  /** "Paste card" (UX-4) — beside the picker, since it too starts a card; shown only while a card is waiting. */
  paste?: ReactNode
  /** «فیلتر» (FIELD-1D) — beside the fold buttons; built by the panel, which holds the day and the filter. Its ticks open below the bar. */
  filter?: ReactNode
}

export function DayControls({ folds, pickerRef, disabled, stickyOffset, onPick, shut, fast, sync, paste, filter }: DayControlsProps) {
  const [panels, setPanels] = useState<HTMLDivElement | null>(null)
  const [bar, setBar] = useState<HTMLDivElement | null>(null)
  useScrollPaddingBelow(bar, stickyOffset)
  return (
    <>
      <div
        ref={setBar}
        className={styles.dayControls}
        data-day-controls
        data-sticky-bar
        style={{ '--sticky-offset': `${String(stickyOffset)}px` } as CSSProperties}
      >
        <NewCardBar ref={pickerRef} variant="compact" disabled={disabled} shut={shut} fast={fast} onPick={onPick} />
        <BarSlotProvider value={panels}>{paste}</BarSlotProvider>
        <FoldControls folds={folds} />
        <BarSlotProvider value={panels}>{filter}</BarSlotProvider>
        <CardOrderToggle />{/* newest first unless he turned it (UX-10A item 2) */}
        <BarSlotProvider value={panels}>{sync}</BarSlotProvider>
      </div>
      <div ref={setPanels} data-day-panels />
    </>
  )
}

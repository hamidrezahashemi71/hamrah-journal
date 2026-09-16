import type { PositionColumns } from '../../../../shared/card-kinds/position.ts'
import { formatScaled } from '../../../../shared/price.ts'
import type { Instrument } from '../../../../shared/schemas/instrument.ts'
import { HUNDREDTHS_SCALE } from './format.ts'

/**
 * **What a plan's copy icon puts on the clipboard** (14b, D-207) — the one function that produces it.
 *
 * The clipboard goes into MetaTrader's order ticket, so this is display-versus-record at its most expensive: a
 * wrong string does not read wrong, it gets executed. Both obvious sources are wrong in opposite directions —
 *
 * | source | gold's entry | why not |
 * |---|---|---|
 * | the rendered figure | whatever the display does today | a display is free to group digits or change them per language |
 * | the raw column | `335842` | scaled by the instrument; MT5 accepts it as a price nothing like the plan's |
 * | **this** | `3358.42` | the record, un-scaled through `formatScaled` |
 *
 * `formatScaled` is integer division, never grouped, and takes no language — so the string is Latin digits and at
 * most one point, with no separator, unit or label. The display happens to call the same helper today; this file
 * exists so that a later change to how the card *reads* cannot reach what gets *pasted*.
 */

/** The four boxes of MT5's order ticket, in its order: Volume, Price, Stop Loss, Take Profit. */
export const COPY_FIELDS = ['volume', 'entry', 'stop', 'target'] as const

export type CopyField = (typeof COPY_FIELDS)[number]

export type CopySource = Pick<
  PositionColumns,
  'volume_lots_hundredths' | 'entry_price_scaled' | 'stop_price_scaled' | 'target_price_scaled'
>

/** `null` for an empty box: there is no icon for it, rather than one that copies a zero or nothing. */
export function clipboardValueOf(field: CopyField, card: CopySource, instrument: Pick<Instrument, 'price_scale'>): string | null {
  if (field === 'volume') return textOf(card.volume_lots_hundredths, HUNDREDTHS_SCALE)
  const scaled = field === 'entry' ? card.entry_price_scaled : field === 'stop' ? card.stop_price_scaled : card.target_price_scaled
  return textOf(scaled, instrument.price_scale)
}

const textOf = (value: number | null, scale: number): string | null => (value === null ? null : formatScaled(value, scale))

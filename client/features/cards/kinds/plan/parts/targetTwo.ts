import type { Card } from '../../../../../../shared/schemas/card.ts'
import { evenSplit, isBeyondFirst, secondHalfOf } from '../../../../../../shared/schemas/plan-parts.ts'
import type { Direction } from '../../../../../../shared/schemas/primitives.ts'
import { formatScaledOrEmpty, HUNDREDTHS_SCALE, parsePositiveScaled, refusalOf } from '../../../risk/format.ts'

/**
 * **The plan form's second target and its halves, as data** (PLAN-PARTS-2, D-1236) — pure: what he typed, what the boxes
 * show, the two columns a save sends, and what refuses it.
 *
 * - **A box he has not touched is its saved figure, never text** (`plan-cancel/box.ts`'s rule): an edit opened before the
 *   instruments arrive has no scale to write its price with, and still saves the price it holds.
 * - **The first half follows the total until he types in it**: half 2 is the total's half, rounded down to the lot step,
 *   half 1 the rest (`evenSplit`). A saved split that is not that one is his, and a new total leaves it.
 * - **It belongs to one symbol.** Another symbol empties the prices (D-088) and this with them; with no position on the card
 *   there is none. Closed, both columns are null — a second target removed is a one-target plan again.
 */
export interface TargetTwoState {
  /** The symbol its price is on; another one on the form closes it. */
  readonly symbol: string | null
  readonly open: boolean
  /** His second target as typed; null while untouched — then the saved figure. */
  readonly target2: string | null
  /** His first half as typed; null while untouched — then the saved split, or the total's halves. */
  readonly part1: string | null
}

/** The saved plan's figures — or a pasted block's, which the form opens on as if they were saved (SCAN-2, D-1267). */
export type Saved = Pick<Card, 'symbol' | 'target2_price_scaled' | 'part1_lots_hundredths' | 'volume_lots_hundredths'>

/** What the form holds beside it, now. */
export interface PlanNow {
  /** Null while the card has no position. */
  readonly symbol: string | null
  readonly direction: Direction | null
  readonly scale: number | null
  readonly lotStep: number | null
  readonly targetScaled: number | null
  readonly totalLots: number | null
}

/** `oneTarget`: a block's size too small for two halves (SCAN-2) — its second target is held, and closed. */
export const openingState = (card: Saved | undefined, oneTarget = false): TargetTwoState => ({
  symbol: card?.symbol ?? null, open: !oneTarget && card !== undefined && card.target2_price_scaled !== null, target2: null, part1: null,
})

/** «+ هدف دوم», pressed: an empty box on the symbol the form is on, its halves following the total. */
export const openedOn = (symbol: string | null): TargetTwoState => ({ symbol, open: true, target2: '', part1: null })
export const CLOSED: TargetTwoState = { symbol: null, open: false, target2: null, part1: null }

export const isOpen = (state: TargetTwoState, now: Pick<PlanNow, 'symbol'>): boolean => state.open && now.symbol !== null && state.symbol === now.symbol

/** The first half while he has not typed one. */
function followedHalf(saved: Saved | undefined, now: PlanNow): number | null {
  const held = saved?.part1_lots_hundredths ?? null
  if (held !== null && (now.lotStep === null || now.totalLots === saved?.volume_lots_hundredths)) return held
  if (now.lotStep === null) return null
  const his = held !== null && held !== evenSplit(saved?.volume_lots_hundredths ?? null, now.lotStep)
  return his ? held : evenSplit(now.totalLots, now.lotStep)
}

const lotsOf = (text: string): number | null => parsePositiveScaled(text, HUNDREDTHS_SCALE, 'volume')

export function part1Of(state: TargetTwoState, saved: Saved | undefined, now: PlanNow): number | null {
  return state.part1 === null ? followedHalf(saved, now) : lotsOf(state.part1)
}

function target2Of(state: TargetTwoState, saved: Saved | undefined, now: PlanNow): number | null {
  if (state.target2 === null) return saved?.target2_price_scaled ?? null
  return now.scale === null ? null : parsePositiveScaled(state.target2, now.scale, 'price')
}

/** What the two boxes show, and the second half's figure beside them. */
export function shownOf(state: TargetTwoState, saved: Saved | undefined, now: PlanNow): { readonly target2: string; readonly part1: string; readonly part2: number | null } {
  const part1 = part1Of(state, saved, now)
  const part2 = secondHalfOf({ volume_lots_hundredths: now.totalLots, part1_lots_hundredths: part1 })
  return {
    target2: state.target2 ?? (now.scale === null ? '' : formatScaledOrEmpty(saved?.target2_price_scaled ?? null, now.scale)),
    part1: state.part1 ?? formatScaledOrEmpty(part1, HUNDREDTHS_SCALE),
    part2: part2 === null || part2 <= 0 ? null : part2,
  }
}

export type PartsColumns = Pick<Card, 'target2_price_scaled' | 'part1_lots_hundredths'>

/** The two columns, both or neither. An unreadable box is null here and refused by `problemsOf` before anything is sent. */
export function columnsOf(state: TargetTwoState, saved: Saved | undefined, now: PlanNow): PartsColumns {
  if (!isOpen(state, now)) return { target2_price_scaled: null, part1_lots_hundredths: null }
  return { target2_price_scaled: target2Of(state, saved, now), part1_lots_hundredths: part1Of(state, saved, now) }
}

export type PartsProblem =
  | { readonly key: 'unreadable'; readonly text: string }
  | { readonly key: 'empty' | 'needsFirst' | 'needsTotal' | 'emptyHalf' | 'range' | 'tooSmall' }
  | { readonly key: 'notBeyond'; readonly side: Direction }

/** What refuses the save, by column — the table's own rules (0096), said under the box first. */
export function problemsOf(state: TargetTwoState, saved: Saved | undefined, now: PlanNow): Partial<Record<keyof PartsColumns, PartsProblem>> {
  if (!isOpen(state, now)) return {}
  const target = targetProblem(state, target2Of(state, saved, now), now)
  const half = halfProblem(state, part1Of(state, saved, now), now)
  return { ...(target === null ? {} : { target2_price_scaled: target }), ...(half === null ? {} : { part1_lots_hundredths: half }) }
}

function targetProblem(state: TargetTwoState, second: number | null, now: PlanNow): PartsProblem | null {
  if (second === null) return state.target2 === null || state.target2.trim() === '' ? { key: 'empty' } : { key: 'unreadable', text: state.target2 }
  if (now.direction === null || now.targetScaled === null) return { key: 'needsFirst' }
  return isBeyondFirst(now.direction, now.targetScaled, second) ? null : { key: 'notBeyond', side: now.direction }
}

function halfProblem(state: TargetTwoState, first: number | null, now: PlanNow): PartsProblem | null {
  if (now.totalLots === null) return { key: 'needsTotal' }
  if (first !== null) return first < now.totalLots ? null : { key: 'range' }
  if (state.part1 === null) return { key: 'tooSmall' }
  return refusalOf(state.part1, HUNDREDTHS_SCALE) === null ? { key: 'emptyHalf' } : { key: 'unreadable', text: state.part1 }
}

/** Its keys in the form's draft; an untouched box writes none, so a reopened draft still shows the saved figure. */
const KEYS = { open: 'secondTarget', target2: 'secondTargetPrice', part1: 'firstHalfLots' } as const

export function draftOf(state: TargetTwoState): Record<string, string> {
  return {
    [KEYS.open]: state.open ? (state.symbol ?? '') : '',
    ...(state.target2 === null ? {} : { [KEYS.target2]: state.target2 }),
    ...(state.part1 === null ? {} : { [KEYS.part1]: state.part1 }),
  }
}

export function fromDraft(values: Readonly<Record<string, string>>, opening: TargetTwoState): TargetTwoState {
  const symbol = values[KEYS.open]
  if (symbol === undefined) return opening // a draft from before the second target
  if (symbol === '') return CLOSED
  return { symbol, open: true, target2: values[KEYS.target2] ?? null, part1: values[KEYS.part1] ?? null }
}

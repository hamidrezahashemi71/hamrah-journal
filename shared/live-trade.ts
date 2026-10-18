import { rHundredthsOf } from './excursion.ts'
import { riskForVolumeMinor, type InstrumentSpec } from './risk.ts'
import type { Direction } from './schemas/primitives.ts'

/**
 * **What an open position stands at, against MetaTrader's quote right now** (FIELD-1B, D-578 … D-581). Pure, integer
 * minor units; a price distance becomes money only through `riskForVolumeMinor` and the journal's instrument (D-252).
 *
 *   price        = the Bid for a long, the Ask for a short — the side that closes it
 *   one side     = the card's opening commission, for the volume still open, rounded up
 *   P/L          = entry → price + swap − 2 × one side            what closing it now would book
 *   R            = (price − entry) ÷ |entry − initial stop|        a price move, `rHundredthsOf` — no money in it
 *   break-even   = entry + (2 × one side − swap) in price, rounded away from the entry
 *   locked       = entry → current stop + swap − 2 × one side     0 while the stop is on the losing side
 *
 * **Display only, and stored nowhere** (ADDENDUM_live_quotes.md §3; D-578): every figure here depends on "the price
 * right now", which is no fact the journal holds. The recorded risk and the card's R stay on the stop when set
 * (D-299, Addendum B §3); this reads the current stop for `locked` alone, and the initial one for R alone.
 *
 * **The commission is the card's own** — what its opening deal paid (21B) — so a card he typed with none is figured on
 * the distance alone and `cost_known` says so: nothing is made up for it.
 */
export interface LiveTradeInput {
  readonly direction: Direction
  readonly instrument: InstrumentSpec
  /** The position as MetaTrader holds it now. */
  readonly position: {
    readonly entry_scaled: number
    readonly stop_scaled: number | null
    readonly volume_lots_hundredths: number
    readonly swap_minor: number
  }
  /** The card's stop when set — the only stop R is measured by. Null: no R. */
  readonly initialStopScaled: number | null
  /** The card's entry, which the initial stop's distance is measured from. */
  readonly cardEntryScaled: number | null
  /** What the card's opening deal paid (negative), and for how much volume. Null when either is not known. */
  readonly opening: { readonly commission_minor: number; readonly volume_lots_hundredths: number } | null
  readonly quote: { readonly bid_scaled: number; readonly ask_scaled: number }
}

export type Locked =
  /** The position has no stop: nothing is guaranteed, and nothing is guessed. */
  | { readonly state: 'no-stop' }
  /** `losing`: the stop is on the losing side of the entry, so it locks nothing (0, never a negative "lock"). */
  | { readonly state: 'known'; readonly minor: number; readonly r_hundredths: number | null; readonly losing: boolean }

export interface LiveTrade {
  /** The side of the quote that closes it. */
  readonly price_scaled: number
  readonly pnl_minor: number
  readonly pnl_r_hundredths: number | null
  readonly break_even_scaled: number
  /** Price to break-even, signed: positive = beyond it, in his favour. Same scale as the prices. */
  readonly beyond_break_even_scaled: number
  readonly locked: Locked
  /** False when the card's opening commission is not known: the figures hold the distance and swap alone. */
  readonly cost_known: boolean
}

const HUNDREDTHS = 100

function exact(value: number, what: string): number {
  if (!Number.isSafeInteger(value)) throw new Error(`${what} is not a safe integer: ${String(value)}`)
  return value
}

/**
 * One side's commission for the volume still open, by the opening deal's own rate — rounded up, as a cost is. The rate
 * is the card's commission over the card's volume: the volume is his to correct, so a correction moves this display
 * figure with it; nothing stored reads it.
 */
export function oneSideMinor(opening: LiveTradeInput['opening'], openVolumeLotsHundredths: number): number | null {
  if (opening === null || opening.volume_lots_hundredths <= 0) return null
  const paid_minor = Math.max(0, -opening.commission_minor)
  return Math.ceil(exact(paid_minor * openVolumeLotsHundredths, 'commission') / opening.volume_lots_hundredths)
}

/** +1 when a higher price is in his favour, −1 when a lower one is. */
const sign = (direction: Direction): 1 | -1 => (direction === 'LONG' ? 1 : -1)

export function liveTrade(input: LiveTradeInput): LiveTrade {
  const { direction, instrument, position, quote } = input
  const s = sign(direction)
  const volume = position.volume_lots_hundredths
  const side_minor = oneSideMinor(input.opening, volume)
  // An unknown commission is not a commission of nothing: with none, the figures hold the distance and the swap alone,
  // and `cost_known` says so on screen. The branch is said, not filled in.
  const costs_minor = side_minor === null ? null : 2 * side_minor
  const net = (gross_minor: number): number => (costs_minor === null ? gross_minor : gross_minor - costs_minor)
  // Entry → a price, as money booked: positive in his favour. `riskForVolumeMinor` measures the distance unsigned.
  const at = (price: number): number => {
    const favour = s * (price - position.entry_scaled)
    const money = riskForVolumeMinor({ instrument, entryScaled: position.entry_scaled, stopScaled: price, volumeLotsHundredths: volume })
    return favour < 0 ? -money : money
  }
  // R is the card's own measure, as the outcome line's (D-476): the move from the card's entry — his to correct — over
  // its stop when set. The money above stays on MetaTrader's entry, which is what the broker books.
  const cardEntry = input.cardEntryScaled
  const initialDistance = input.initialStopScaled === null || cardEntry === null ? null : Math.abs(cardEntry - input.initialStopScaled)
  const rOf = (price: number): number | null => (initialDistance === null || cardEntry === null ? null : rHundredthsOf(s * (price - cardEntry), initialDistance))

  const price_scaled = direction === 'LONG' ? quote.bid_scaled : quote.ask_scaled
  const break_even_scaled = position.entry_scaled + s * breakEvenOffsetScaled(-net(position.swap_minor), volume, instrument)

  const stop = position.stop_scaled
  const losing = stop !== null && s * (stop - position.entry_scaled) < 0
  const locked: Locked = stop === null
    ? { state: 'no-stop' }
    : losing
      ? { state: 'known', minor: 0, r_hundredths: 0, losing: true }
      : { state: 'known', minor: net(at(stop) + position.swap_minor), r_hundredths: rOf(stop), losing: false }

  return {
    price_scaled,
    pnl_minor: net(at(price_scaled) + position.swap_minor),
    pnl_r_hundredths: rOf(price_scaled),
    break_even_scaled,
    beyond_break_even_scaled: s * (price_scaled - break_even_scaled),
    locked,
    cost_known: side_minor !== null,
  }
}

/**
 * **How far past the entry the price must go to earn back `costs_minor`**, in the price's own integers — rounded up,
 * so the break-even shown is never one he would still lose at. Negative costs (a swap credited beyond the
 * commissions) bring it inside the entry, rounded toward the entry for the same reason.
 *
 *   offset = ⌈ costs × price_scale × 100 ÷ (volume_hundredths × value_per_unit) ⌉
 */
function breakEvenOffsetScaled(costs_minor: number, volumeLotsHundredths: number, instrument: InstrumentSpec): number {
  const denominator = exact(volumeLotsHundredths * instrument.value_per_unit_minor, 'break-even denominator')
  if (denominator === 0) return 0
  return Math.ceil(exact(costs_minor * instrument.price_scale * HUNDREDTHS, 'break-even numerator') / denominator)
}

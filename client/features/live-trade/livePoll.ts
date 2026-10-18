import type { PositionAnswer } from '../../../shared/live-position.ts'
import type { QuoteAnswer } from '../../../shared/quote.ts'

/**
 * **When a #trade card reads MetaTrader, and what it then holds** (FIELD-1B item 1, D-578). Pure: the hook
 * (`useLiveTrade.ts`) owns the timer and the requests, and asks these functions every question.
 *
 * ## The switch
 *
 * «قیمت لحظه‌ای» is ADDENDUM_live_quotes.md §4's switch: off on every load and remembered nowhere. Pressed, the card
 * polls; it stops for good on «توقف», on a hidden tab, and when MetaTrader no longer holds the position — and a tab
 * shown again does not start it (a stop is a stop). Folding the card, deleting it and going to another day unmount it,
 * which ends its timer with nothing to decide here.
 *
 * ## Fresh, then stale — never gone
 *
 * For this card alone (owner's ruling, 2026-10-18, amending §5 here): a quote is fresh until **two intervals** pass with
 * no fresh read; the age is always on screen; after that the lines dim, say «قدیمی», and keep their last values. The
 * calculator keeps its ten seconds (D-532).
 */
export const INTERVALS_MS = [30_000, 60_000, 120_000, 300_000] as const
export type IntervalMs = (typeof INTERVALS_MS)[number]
/** The floor and the default: 30 s. */
export const DEFAULT_INTERVAL_MS: IntervalMs = 30_000

/** A stored interval, read: one of the four choices, else the default — nothing below the floor is ever used. */
export function intervalOf(stored: unknown): IntervalMs {
  const value = typeof stored === 'string' ? Number(stored) : stored
  return INTERVALS_MS.find((choice) => choice === value) ?? DEFAULT_INTERVAL_MS
}

export type Poll =
  | { readonly state: 'off' }
  | { readonly state: 'on' }
  | { readonly state: 'stopped'; readonly why: 'pressed' | 'hidden' | 'closed' }

export type PollEvent = 'press' | 'hidden' | 'closed'

export const POLL_OFF: Poll = { state: 'off' }

export function nextPoll(poll: Poll, event: PollEvent): Poll {
  if (event === 'press') return poll.state === 'on' ? { state: 'stopped', why: 'pressed' } : { state: 'on' }
  if (poll.state !== 'on') return poll
  return { state: 'stopped', why: event }
}

/** Why there is nothing to show: MetaTrader cannot be reached, or it has no usable figure for this card. */
export type Problem = 'unreachable' | 'unavailable'

export interface Reading {
  readonly quote: { readonly bid_scaled: number; readonly ask_scaled: number; readonly price_scale: number } | null
  /** When the last fresh quote was read, and its own age then — the age on screen counts on from these. */
  readonly freshAtMs: number | null
  readonly ageAtReadSeconds: number
  readonly position: Extract<PositionAnswer, { state: 'open' }> | null
  readonly problem: Problem | null
}

export const NO_READING: Reading = { quote: null, freshAtMs: null, ageAtReadSeconds: 0, position: null, problem: null }

/** Absences that mean MetaTrader is not there at all, rather than that it has nothing for this card. */
const UNREACHABLE: readonly string[] = ['connector', 'terminal', 'route', 'unreadable']

/**
 * One tick's two answers folded into what the card holds. **A failed read keeps the last figures** — they go stale
 * by the clock, never by a guess — and says why nothing new came. `null` for an answer is a request that failed.
 */
export function applyReading(before: Reading, quote: QuoteAnswer | null, position: PositionAnswer | null, nowMs: number): Reading {
  const problems: Problem[] = []
  const reason = (answer: { state: string; reason?: string } | null): void => {
    if (answer === null) problems.push('unreachable')
    else if (answer.state === 'absent') problems.push(UNREACHABLE.includes(answer.reason ?? '') ? 'unreachable' : 'unavailable')
  }
  reason(quote)
  reason(position)
  const fresh = quote?.state === 'present' ? quote : null
  return {
    quote: fresh === null ? before.quote : { bid_scaled: fresh.bid_scaled, ask_scaled: fresh.ask_scaled, price_scale: fresh.price_scale },
    freshAtMs: fresh === null ? before.freshAtMs : nowMs,
    ageAtReadSeconds: fresh === null ? before.ageAtReadSeconds : fresh.age_seconds,
    position: position?.state === 'open' ? position : before.position,
    problem: problems.includes('unreachable') ? 'unreachable' : problems.includes('unavailable') ? 'unavailable' : null,
  }
}

/** The quote's age now, in whole seconds: its own age when read, counted on from the read. Null with none. */
export function ageSeconds(reading: Reading, nowMs: number): number | null {
  if (reading.freshAtMs === null) return null
  return reading.ageAtReadSeconds + Math.max(0, Math.floor((nowMs - reading.freshAtMs) / 1000))
}

/** Stale once two intervals have passed since the last fresh read. */
export function isStale(reading: Reading, nowMs: number, intervalMs: IntervalMs): boolean {
  return reading.freshAtMs !== null && nowMs - reading.freshAtMs > 2 * intervalMs
}

/**
 * **Which cards get the button**: one linked to a MetaTrader position, not yet closed whole by the cards that settle
 * it (owner's ruling, 2026-10-18: a partial close keeps it, on the volume still open). A close of unknown volume is
 * not taken as partial. MetaTrader then has the last word — `closed` stops the poller.
 */
export function mayGoLive(
  card: { readonly mt5_position_ticket: string | null; readonly volume_lots_hundredths: number | null },
  settling: readonly { readonly closed_volume_lots_hundredths: number | null }[],
): boolean {
  if (card.mt5_position_ticket === null || card.volume_lots_hundredths === null) return false
  let closed = 0
  for (const close of settling) {
    if (close.closed_volume_lots_hundredths === null) return false
    closed += close.closed_volume_lots_hundredths
  }
  return closed < card.volume_lots_hundredths
}

/**
 * **The position MetaTrader holds under this card's ticket is this card's trade** — the same symbol and side. The ticket
 * is the sync's, but the symbol and side are his to correct: a card that no longer matches its position shows no live
 * figure and sizes no add, rather than one market's quote against another's entry (`data-integrity-reviewer`, D-579).
 */
export function positionMatches(
  card: { readonly symbol: string | null; readonly direction: 'LONG' | 'SHORT' | null },
  position: { readonly symbol: string; readonly direction: 'LONG' | 'SHORT' },
): boolean {
  return card.symbol === position.symbol && card.direction === position.direction
}

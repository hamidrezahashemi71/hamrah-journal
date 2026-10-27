import type { QuoteAbsence, QuoteAnswer } from '../../../../../shared/quote.ts'
import { fillingSide, quoteText } from '../../../calculator/entryFromQuote.ts'
import type { Direction } from '../../risk/types.ts'

/**
 * **«قیمت لحظه‌ای» beside the plan's entry** (PLAN-2 item 1, D-766). Pure, and the hook around it does nothing on its
 * own: **one read of MetaTrader's quote per press, and none without one** (owner's ruling, 2026-10-27) — no read when
 * the symbol is picked, no interval. A buy is filled at the Ask, a sell at the Bid (`fillingSide`); what lands in the
 * box is text he can change, like any he typed (ADDENDUM_live_quotes.md §3) — the quote itself is stored nowhere.
 */

/** Why the button is greyed: nothing to read for yet, or what the last press found. */
export type LiveEntryBlock = 'no-symbol' | 'no-side' | QuoteAbsence

/** What a press found, for the symbol and side it was pressed on — a new symbol or side asks again. */
export interface LiveEntryRead {
  readonly symbol: string
  readonly direction: Direction
  readonly answer: QuoteAnswer
}

export function liveEntryBlock(symbol: string | null, direction: Direction | null, last: LiveEntryRead | null): LiveEntryBlock | null {
  if (symbol === null) return 'no-symbol'
  if (direction === null) return 'no-side'
  if (last !== null && last.symbol === symbol && last.direction === direction && last.answer.state === 'absent') return last.answer.reason
  return null
}

/**
 * **His press**: one read, then the entry — or the reason there is none. A read that throws (the journal's server or
 * the connector gone) is `connector`: absence, said in a word, never a price.
 */
export async function pressLiveEntry({ symbol, direction, read, place }: {
  symbol: string
  direction: Direction
  read: () => Promise<QuoteAnswer>
  /** Put the price in the entry box — it moves the entry and re-sizes from the stop he set (`placeEntryKeepingStop`). */
  place: (text: string) => void
}): Promise<LiveEntryRead> {
  let answer: QuoteAnswer
  try {
    answer = await read()
  } catch {
    answer = { state: 'absent', reason: 'connector' }
  }
  if (answer.state === 'present') place(quoteText(fillingSide(direction), answer))
  return { symbol, direction, answer }
}

/**
 * **How old the price in the box is, now** — its age when read plus the seconds since, while the box still holds the
 * text the press put there for this symbol. One keystroke and it is his, and no age is claimed (the calculator's
 * D-537 rule). It keeps counting past ten seconds: it is the age of a price he took, said as such.
 */
export function liveEntryAge(last: LiveEntryRead | null, symbol: string | null, entryText: string, nowMs: number): number | null {
  if (last === null || last.symbol !== symbol || last.answer.state !== 'present') return null
  if (quoteText(fillingSide(last.direction), last.answer) !== entryText) return null
  const since = Math.floor((nowMs - Date.parse(last.answer.read_at)) / 1000)
  return Number.isFinite(since) && since >= 0 ? last.answer.age_seconds + since : null
}

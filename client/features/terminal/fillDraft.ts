import { parseMoneyToMinor } from '../../../shared/money.ts'
import { parsePriceToScaled } from '../../../shared/price.ts'
import type { InstrumentFill } from '../../../shared/schemas/instrument-fill.ts'

/**
 * **What he typed into the fill form, and whether it reads** (day 20).
 *
 * Pure and separate from the component for the usual reason: this is where typed text becomes the
 * integers the journal stores, and that conversion is worth a test of its own rather than being tangled
 * in a render. The component holds the strings; this decides what they mean.
 *
 * Every parser here is an existing one — `parsePriceToScaled` for the two prices at the instrument's own
 * scale, `parseMoneyToMinor` for the profit. Nothing new reads a decimal, which is D-022's rule: a second
 * parser is the defect.
 */

/** Five boxes, all strings, because a half-typed number is a string and not a number (D-097). */
export interface FillDraft {
  readonly ticket: string
  readonly volume: string
  readonly open: string
  readonly close: string
  readonly profit: string
}

export const EMPTY_FILL_DRAFT: FillDraft = { ticket: '', volume: '', open: '', close: '', profit: '' }

export type FillDraftField = keyof FillDraft

/**
 * **The first box that does not read, named** — so the screen points at it rather than saying the form is
 * wrong. `ok` carries the fill as the route's own payload shape, so nothing is assembled twice.
 */
export type FillDraftRead =
  | { readonly ok: true; readonly fill: InstrumentFill }
  | { readonly ok: false; readonly field: FillDraftField }

/** A ticket is the digits MetaTrader shows. The namespace is added below, never typed. */
const TICKET_DIGITS = /^[1-9]\d*$/

/**
 * **Typed text to one fill, or the first field that is not readable.**
 *
 * `login` is not typed: it comes from the terminal reading the screen already has, and the server
 * asserts it again against a fresh `account_info()` before writing. A login he could type would be a
 * claim nobody checked.
 *
 * **The ticket is sent as `POSITION:<n>`.** The form confirms from a closed *position*, which is what the
 * terminal's History tab shows him and what his evidence is. `DEAL:<n>` is equally valid to the schema and
 * the route, and is deliberately not offered here: there is nothing on this screen that reads deals yet,
 * so a namespace picker would be a control with one usable option.
 */
export function readFillDraft(draft: FillDraft, priceScale: number, login: number): FillDraftRead {
  const ticket = draft.ticket.trim()
  if (!TICKET_DIGITS.test(ticket)) return { ok: false, field: 'ticket' }

  const scaled: Partial<Record<FillDraftField, number>> = {}
  for (const field of ['volume', 'open', 'close'] as const) {
    try {
      // The volume is hundredths of a lot, the prices are at the instrument's own scale.
      scaled[field] = parsePriceToScaled(draft[field], field === 'volume' ? 100 : priceScale)
    } catch {
      return { ok: false, field }
    }
  }

  let profit_minor: number
  try {
    profit_minor = parseMoneyToMinor(draft.profit)
  } catch {
    return { ok: false, field: 'profit' }
  }

  // Zero is refused here as well as by the schema and by the column: a fill that paid nothing proves
  // nothing, and the box he can fix is on this screen.
  if (profit_minor === 0) return { ok: false, field: 'profit' }
  if (scaled.volume === undefined || scaled.volume <= 0) return { ok: false, field: 'volume' }
  if (scaled.open === undefined || scaled.open <= 0) return { ok: false, field: 'open' }
  if (scaled.close === undefined || scaled.close <= 0) return { ok: false, field: 'close' }

  return {
    ok: true,
    fill: {
      login,
      ticket: `POSITION:${ticket}`,
      open_price_scaled: scaled.open,
      close_price_scaled: scaled.close,
      volume_lots_hundredths: scaled.volume,
      profit_minor,
    },
  }
}

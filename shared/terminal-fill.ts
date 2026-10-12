import type { PositionColumns } from './card-kinds/position.ts'
import type { Instrument } from './schemas/instrument.ts'
import type { PlanSource } from './schemas/primitives.ts'
import { definitionFor } from './instrument-definition.ts'
import type { Ticket, TicketNamespace, TerminalOrder, TerminalPosition } from './schemas/terminal.ts'

/**
 * **The rules the MetaTrader fill obeys, as functions of their inputs** (day 18).
 *
 * Pure: no SQL, no `fs`, no clock (`CLAUDE.md` rule 8). Everything here is a decision about two sets
 * of numbers that came from two different machines, and every one of those decisions is the kind that
 * has to be testable by hand — because a wrong answer is a card that *looks right*, with a figure in
 * it that no one typed and nothing else will contradict.
 *
 * **What this file does not do is write.** It answers "may this be filled, and with what?", and the
 * caller shows the answer to him before anything becomes a row. `SPEC.md`'s line decides that:
 * *derive what is a function of recorded facts, record what was a human decision.* MetaTrader supplies
 * a plan's **numbers**; it does not supply its **existence** (D-024, D-026, D-045).
 */

/**
 * Whether the terminal on this machine is the account the card would be written in (D-244).
 *
 * Computed once for a snapshot rather than per row: which account the terminal is logged into is a
 * fact about the terminal, not about an individual order.
 */
export type Binding = 'unbound' | 'matching' | 'mismatched'

export function bindingOf(journalNumber: number | null, terminalNumber: number): Binding {
  if (journalNumber === null) return 'unbound'
  return journalNumber === terminalNumber ? 'matching' : 'mismatched'
}

/**
 * Why a row cannot be filled. Each names the thing it refuses, because a refusal he cannot act on is
 * indistinguishable from the app being broken.
 */
export type FillRefusal =
  | { reason: 'unknown-symbol'; symbol: string }
  | { reason: 'scale-mismatch'; symbol: string; terminalScale: number; journalScale: number }

/** What the form opens with: the columns MetaTrader knows, and the two facts about where they came from. */
export interface PlanFill {
  seed: Pick<
    PositionColumns,
    | 'symbol'
    | 'direction'
    | 'entry_price_scaled'
    | 'stop_price_scaled'
    | 'target_price_scaled'
    | 'volume_lots_hundredths'
  >
  mt5_ticket: Ticket
  plan_source: PlanSource
  /**
   * Which list the row came from. Carried rather than re-derived by splitting the ticket apart: the
   * connector wrote that prefix from the MT5 function it called (D-233), and reading it back out here
   * would be a second opinion about a fact that already has one. It is also what the registry is asked
   * with, to find the kind this row opens, so that no caller has to name a kind.
   */
  namespace: PlanNamespace
  /**
   * The scale both systems agreed on — equal to the instrument's, because a disagreement is what this
   * function refuses. Carried on the fill so that anything **showing** these integers formats them with
   * the scale they were **checked** against, rather than looking the instrument up a second time. Two
   * lookups are two chances to use a different row, and the whole point of the check above is that a
   * price shown at the wrong scale looks like a real number.
   */
  scale: number
}

export type FillOutcome = { ok: true; fill: PlanFill } | { ok: false; refusal: FillRefusal }

/**
 * Where a plan's numbers came from, by the namespace of the ticket they were read off.
 *
 * A map rather than a condition, so the two enums are set side by side and a third namespace is a
 * compile error here rather than a silent `undefined`. `DEAL` is absent because a plan is never filled
 * from a closed deal — its outcome is known, every warning would pass by construction, and the card
 * would be prophecy written after the fact (`PHASE2_MT5_FILL_SPEC.md` §11). The registry says the same
 * thing in `filledFromTerminal`; this says what it means for the column.
 */
const PLAN_SOURCE_OF = {
  ORDER: 'PENDING_ORDER',
  POSITION: 'OPEN_POSITION',
} as const satisfies Partial<Record<TicketNamespace, PlanSource>>

/**
 * The namespaces a plan can be filled from, read off the map above rather than written again — so
 * `planFillFor` cannot be called with `DEAL` at all. An unreachable branch returning some other
 * refusal would have been a lie about why, and one nobody would ever see to correct.
 */
export type PlanNamespace = keyof typeof PLAN_SOURCE_OF

/**
 * **The journal's instrument is never guessed from the broker's string.**
 *
 * No suffix stripping, no prefix matching, and no falling back to the only seeded row because it is the
 * only one. `XAUUSD.m` and `XAUUSD` may be the same market with a different contract size, and
 * `value_per_unit_minor` multiplies the money at risk on every card filled afterwards — so a wrong
 * match is not a wrong label, it is a wrong lot size.
 *
 * Measured against his live terminal on 2026-09-18: his broker says `XAUUSD`, exactly the seeded row,
 * so this lookup is exact today. It stays a lookup rather than a rule about strings precisely so that
 * the day a broker says something else, the answer is a refusal and not a guess. Mapping a second
 * spelling is then a row in `instruments`, which is what that table exists for; a per-account mapping
 * is a v1.0 question (two friends, two brokers) and deliberately not this session's.
 */
function instrumentFor(symbol: string, instruments: readonly Instrument[]): Instrument | undefined {
  return definitionFor(instruments, symbol) ?? undefined
}

/**
 * **What a `#plan` form opens with, or why it may not open at all.**
 *
 * Filled: symbol, direction, volume, entry, stop, target, the namespaced ticket and the source. That is
 * every column of `POSITION_COLUMNS` MetaTrader knows about.
 *
 * **Not filled, and it is correct that they are empty:** timeframe, body, and the reason he took the
 * trade. Those are the entire content of a plan as a judgement, and MetaTrader has no opinion about
 * them. Nor the risk percentage: on a plan that is what he *asked for*, measured against the balance
 * the card is saved at, and the form computes it from the volume rather than inventing an intent.
 *
 * **Nor the time.** The form opens the way a new card opens — D-211's `clockNow`, his clock, his
 * machine — and the order's setup time is neither read nor written. MT5 §5's broker clock is a defect
 * class this project has already committed three times, and it is the first decision of the `#trade`
 * session, where deals genuinely carry times. A `#plan` records when *he* planned, which is now; if he
 * fills from an order placed yesterday, the date and time fields are on the form and he corrects them.
 */
export function planFillFor(
  row: TerminalOrder | TerminalPosition,
  namespace: PlanNamespace,
  instruments: readonly Instrument[],
): FillOutcome {
  const instrument = instrumentFor(row.symbol, instruments)
  if (instrument === undefined) {
    return { ok: false, refusal: { reason: 'unknown-symbol', symbol: row.symbol } }
  }

  /**
   * **A scale that disagrees is the same class of error as an account that disagrees, and it refuses
   * the same way** — an application of D-244, not a new rule.
   *
   * The integers crossing this boundary mean nothing without the scale that resolves them: `437648` is
   * 4376.48 at 100 and 43.7648 at 10000. If the two systems disagree about which, every price on the
   * card is wrong by a factor of ten and *looks like a real number* — there is no downstream check that
   * would catch it and no way to notice later except by reading the chart again.
   */
  if (row.price_scale !== instrument.price_scale) {
    return {
      ok: false,
      refusal: {
        reason: 'scale-mismatch',
        symbol: row.symbol,
        terminalScale: row.price_scale,
        journalScale: instrument.price_scale,
      },
    }
  }

  return {
    ok: true,
    fill: {
      seed: {
        symbol: instrument.symbol,
        direction: row.direction,
        entry_price_scaled: row.entry_scaled,
        stop_price_scaled: row.stop_scaled,
        target_price_scaled: row.target_scaled,
        volume_lots_hundredths: row.volume_lots_hundredths,
      },
      mt5_ticket: row.ticket,
      plan_source: PLAN_SOURCE_OF[namespace],
      scale: instrument.price_scale,
      namespace,
    },
  }
}

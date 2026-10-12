import { definitionFor } from '../../../../shared/instrument-definition.ts'
import type { Instrument } from '../../../../shared/schemas/instrument.ts'

/**
 * **Which instrument a position form is on** — moved out of `positionRules.ts` on day 22, when removing
 * the default (D-305) took that file past the ~250-line rule. Pure, and the only place the rule lives.
 */

/**
 * **The Symbol box shows what the save writes, and nothing else.** D-101's twin, 11c″.
 *
 * D-101 was a value he chose being discarded. This was a value he never chose being displayed: a new
 * plan opened with `XAUUSD` in the box, and if no position control was touched the card saved with no
 * symbol and reopened as `—`. The screen was the one that lied. It is not cosmetic — a stored price is
 * an integer whose meaning *is* the symbol (`439412` is 4394.12 or 4.39412 depending on it, D-088).
 *
 * - `working` — the instrument prices are parsed against while he types: the one he chose, else the
 *   account's **only** instrument (`soleSymbol`), else none. With one row the first keystroke in Entry
 *   still has a scale before he touches Symbol. **With two it does not, and that is the point** (D-273,
 *   D-305): `instruments[0]` of an alphabetical list was the journal choosing a *multiplier* for him —
 *   `US30` sorts before `XAUUSD`, so a second row would have re-priced every new card. With no working
 *   instrument the price boxes are inert (`PriceField`'s null scale) rather than parsed against a guess.
 * - `shown` — `working` when the card has a position, **null when it does not**. This is the value
 *   the box displays and the value `positionPayload` writes; there is no second one to drift.
 *
 * Deriving the default here at render, rather than capturing `instruments[0]` in state when the form
 * opens, also closes a quieter gap: the instruments table loads asynchronously, and a dialog opened
 * before it arrived kept a null symbol for its whole life.
 */
export function resolveSymbol({
  hasPosition,
  chosen,
  instruments,
}: {
  hasPosition: boolean
  chosen: string | null
  instruments: readonly (Pick<Instrument, 'symbol'> & Partial<Pick<Instrument, 'account_id'>>)[]
}): { working: string | null; shown: string | null } {
  const working = chosen ?? soleSymbol(instruments)
  return { working, shown: hasPosition ? working : null }
}

/**
 * **The default, which exists only when there is nothing to choose between** (owner's ruling, D-273).
 * Exactly one row: that row. None, or more than one: null — he picks. Shared with the scratch
 * calculator so the two cannot come to disagree about when the journal may pick for him.
 *
 * **Sole on this account** (migration 0027): the list is one account's own definitions, so a symbol another
 * account defines never makes it two — and never one. Asked through `definitionFor`, which refuses a list that
 * spans accounts rather than letting another broker's row be the default.
 */
export function soleSymbol(instruments: readonly (Pick<Instrument, 'symbol'> & Partial<Pick<Instrument, 'account_id'>>)[]): string | null {
  const only = instruments.length === 1 ? (instruments[0]?.symbol ?? null) : null
  return definitionFor(instruments, only)?.symbol ?? null
}

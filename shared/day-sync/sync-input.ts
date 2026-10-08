import type { Card } from '../schemas/card.ts'
import type { DealsSnapshot } from '../schemas/deal.ts'
import type { Instrument } from '../schemas/instrument.ts'
import type { Binding } from '../terminal-fill.ts'

/**
 * **What the sync engine is handed** (`propose.ts`) — moved out of it on 23B-2, when the second scope took that file past
 * the ~250-line rule. One reading of MetaTrader and the journal as it stands; the engine adds nothing to them.
 */

export interface DaySyncInput extends SyncFacts {
  /** The tab he is on — the only day the sync acts on (§2). */
  readonly day: string
  /** The day's live cards, for hand-written look-alikes. */
  readonly dayCards: readonly Card[]
}

/**
 * **The same engine over any set of days** (day 23B-2, "sync what's missing"). The day sync is this with the tab
 * alone in scope; the missing sync puts every day from the account's opening in it, so one preview can hold a
 * `#trade` row on one day and the `#result` row that settles it on the next — linked in the same write.
 */
export interface SyncInput extends SyncFacts {
  /** Whether a local day is one the sync acts on. A fact on any other day is not a row. */
  readonly inScope: (day: string) => boolean
  /** The live cards of the days in scope — a row's look-alikes are only ever the cards filed on its own day. */
  readonly scopeCards: readonly Card[]
}

interface SyncFacts {
  /**
   * The day the account opened in the journal (23B-2). A position opened before it has its entry inside the initial
   * balance, so its close is written without a `#trade` rather than held back for one that will never be written.
   * Absent: every opening is one he could still sync.
   */
  readonly openedOn?: string
  readonly snapshot: DealsSnapshot
  readonly instruments: readonly Instrument[]
  readonly binding: Binding
  /** Every live card in the account that holds a ticket, of any kind — what is already synced. */
  readonly ticketed: readonly Card[]
  /** Every DELETED card in the account that holds a ticket: a row it held is proposed unticked (D-324). */
  readonly deletedTicketed: readonly Card[]
  /** The account's open plans — a plan no live trade is recorded from — for a typed plan a deal came from (D-326). */
  readonly openPlans: readonly Card[]
}

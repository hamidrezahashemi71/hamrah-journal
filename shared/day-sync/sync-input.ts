import type { Measurement } from '../clock-history.ts'
import type { LedgerPair } from '../order-halves.ts'
import type { Card } from '../schemas/card.ts'
import type { DealsSnapshot } from '../schemas/deal.ts'
import type { RemovedTicket } from '../schemas/deleted-ticket.ts'
import type { Instrument } from '../schemas/instrument.ts'
import type { RecorderFileEntry } from '../stops/recorder-file.ts'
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

/**
 * **What the connector read for the stops** (day 23C-2): the recorder's files, and the tab's day of this terminal's log.
 * `localOffsetMinutes` is his clock's offset on that day, found by the http layer so the engine stays pure.
 */
export interface StopReads {
  readonly recorder: readonly RecorderFileEntry[]
  /** The tab's local day and its log lines naming the account; null when the log was absent or unreadable. */
  readonly log: { readonly day: string; readonly lines: readonly string[] } | null
  readonly localOffsetMinutes: number
}

interface SyncFacts {
  /**
   * **The stops' reads** (23C-2), required so a route cannot forget them. Null: the recorder was not read — an older
   * connector, or none — and only the opening order answers "stop when set"; no stop row is proposed.
   */
  readonly stopReads: StopReads | null
  /**
   * The day the account opened in the journal (23B-2). A position opened before it has its entry inside the initial
   * balance, so its close is written without a `#trade` rather than held back for one that will never be written.
   * Absent: every opening is one he could still sync.
   */
  readonly openedOn?: string
  readonly snapshot: DealsSnapshot
  /**
   * **The broker's clock as kept so far** (`broker_clock_offsets`, oldest broker day first; day 23B-4). Each stamp is
   * placed by the offset valid on its date; this read's own measurement is appended by the engine. Required, with no
   * default: forgetting it must not quietly place every deal by today's offset.
   */
  readonly clockHistory: readonly Measurement[]
  /**
   * **What a deposit or a withdrawal is judged against** (23B-4): the account's initial balance, and whether this read
   * reaches back to the day it opened (the exact-sum rule, `openingDeposits`). Null: no balance row is proposed — a
   * caller that does not know the account cannot tell the initial balance's money from new money. Required, so the
   * routes cannot leave it out by forgetting it.
   */
  readonly balanceFacts: { readonly initialBalanceMinor: number; readonly readsTheOpening: boolean } | null
  readonly instruments: readonly Instrument[]
  readonly binding: Binding
  /** Every live card in the account that holds a ticket, of any kind — what is already synced. */
  readonly ticketed: readonly Card[]
  /** Every ticket whose card he deleted, or deleted and then destroyed (0022): a row it held is proposed unticked (D-324). */
  readonly deletedTicketed: readonly RemovedTicket[]
  /** The account's open plans — a plan no live trade is recorded from — for a typed plan a deal came from (D-326). */
  readonly openPlans: readonly Card[]
  /** The ids of the account's plans a closure already holds (23B-5): an ended order's plan already closed is synced. */
  readonly closedPlanIds: readonly string[]
  /**
   * **Every order ticket the plan executor placed in this account** (UX-9, D-1013) — a plan sent again holds several.
   * Each is its plan's own: never a #plan row, never matched to a typed plan, and its unfilled end never closes the plan
   * (M3: the plan stays open to be sent again). Required, so no caller can forget it.
   */
  readonly executorTickets: readonly string[]
  /** The account's two-target sends on this login, as pairs of orders (D-1241): their two trades are one leg. None, when left out. */
  readonly orderPairs?: readonly LedgerPair[]
}

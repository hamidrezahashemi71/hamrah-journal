import type { Card } from '../schemas/card.ts'
import { linkFillFor } from './link-fill.ts'
import { twinFacts } from './look-alikes.ts'
import type { DeletedHolder, SyncRow } from './proposal.ts'

/*
 * What a `#plan` or `#trade` row defaults to — moved out of `propose.ts` on PLAN-1, when the exact plan match would
 * have taken that file past the ~250-line rule. Moved whole, with the one case the match added.
 */

export type RowCore = Omit<SyncRow, 'settles' | 'twin' | 'link' | 'deleted' | 'plan_twin' | 'opening_sum' | 'choice'>

/** The card of his a row sits beside, and how it was found. */
export interface Beside {
  readonly twin: Card | null
  /**
   * **The twin is the order's own plan** (`planMatchOf`, PLAN-1): the same symbol, side, entry, stop and volume, and
   * the only open plan that is. `false` for a look-alike, which shares a size and a quarter of an hour and no more.
   */
  readonly exact: boolean
}

/**
 * **The row as the preview offers it.** A twin, or a card he deleted holding this ticket, makes the default
 * `skip` — never `write`, which would put a second card beside his own or bring back one he removed, and never
 * `link` for a look-alike, which is his choice alone (R-a). Both are named on the row, so the reason is on screen.
 *
 * **One default is `link`: a pending order that is exactly a plan he wrote** (PLAN-1, owner's instruction
 * 2026-10-13 — "link it instead of creating a duplicate"). Only when linking has the ticket to give, nothing he
 * deleted held it, and the order is still working: an order that already ended is a dead plan either way, and stays
 * unticked for him to choose.
 */
export function withChoice(core: RowCore, beside: Beside, deleted: DeletedHolder | null, typedPlan: Card | null): SyncRow {
  const { twin } = beside
  const link = twin === null ? null : linkFillFor(core, twin)
  const linksItself = beside.exact && link !== null && link.fills.includes('mt5_ticket') && deleted === null && core.closure === null
  return {
    ...core,
    settles: null,
    twin: twin === null ? null : twinFacts(twin),
    link,
    deleted,
    // A ticket's plan outranks a typed one: only a deal no ticket links to is offered his own plan (D-326) — and not
    // beside a twin that already names its plan, where linking could never land it (`data-integrity-reviewer`, 23B-1).
    plan_twin: typedPlan === null || core.plan !== null || (twin !== null && twin.from_plan_card_id !== null) ? null : twinFacts(typedPlan),
    opening_sum: null,
    // A plan for an order already ended is written only if he asks (spec §3's last row): a dead plan, unticked.
    choice: linksItself ? 'link' : twin === null && deleted === null && core.closure === null ? 'write' : 'skip',
  }
}

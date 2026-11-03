import { z } from 'zod'

import { IdSchema } from './primitives.ts'

/**
 * **A #live card's link to its trade, and one card drawn under another** (LIVE-1 and its AMENDMENT A, migration 0057).
 *
 * - `live_of_card_id` — the #trade a #live annotates: on a #live always, on nothing else (the kind's payload declares
 *   it). Written once, at the #live's birth, from the trade he was editing (`live-cards.ts`).
 * - `live_revision_id` — that trade's revision the #live was born from (FIELD-1E's event). Null only on a #live a
 *   restore put back without its revision (D-605: missing history never refuses a restore).
 * - `attached_to_card_id` — the ONE nesting structure, common to every kind: the card this one is drawn under, set by
 *   his drag (`attach-routes.ts`) or by a #live's birth. A #live nests under its own trade or nowhere.
 *
 * All three are out of the create and the patch, and out of the repository's UPDATE (D-087's two places): a #live is
 * written by the server alone, and the attachment has its own route, as ★ has (D-594).
 */
export const RevisionIdSchema = z.int().positive()

/** In DDL order — the lists `NEVER_UPDATED` and both request schemas leave out. */
export const LIVE_COLUMNS = ['live_of_card_id', 'live_revision_id'] as const
export const ATTACHMENT_COLUMN = 'attached_to_card_id'

/** The three, as the create, the patch and the repository's UPDATE leave them out (D-087's two places). */
export const NESTING_COLUMNS = [...LIVE_COLUMNS, ATTACHMENT_COLUMN] as const
export const NESTING = { live_of_card_id: true, live_revision_id: true, attached_to_card_id: true } as const satisfies Record<(typeof NESTING_COLUMNS)[number], true>

/** As the row declares them: null on everything written before 0057 (D-074). */
export const LIVE_PAYLOAD = {
  live_of_card_id: IdSchema.nullable().default(null),
  live_revision_id: RevisionIdSchema.nullable().default(null),
}

export const ATTACHMENT_PAYLOAD = {
  attached_to_card_id: IdSchema.nullable().default(null),
}

/** `attached_to_another_card` and `live_nests_only_under_its_trade`, as sentences. */
export function assertNestingIsWhole(
  row: { id: string; live_of_card_id: string | null; attached_to_card_id: string | null },
  ctx: z.RefinementCtx,
): void {
  if (row.attached_to_card_id === row.id) {
    ctx.addIssue({ code: 'custom', path: ['attached_to_card_id'], message: 'a card is never drawn under itself' })
  }
  if (row.live_of_card_id !== null && row.attached_to_card_id !== null && row.attached_to_card_id !== row.live_of_card_id) {
    ctx.addIssue({ code: 'custom', path: ['attached_to_card_id'], message: 'a #live is drawn under its own trade or nowhere' })
  }
}

import { z } from 'zod'

import { isClosable } from '../card-kinds/link.ts'
import type { CardKindId } from '../card-kinds/types.ts'
import { BlockShaSchema, OUTSIDE_CLOCKS, ScanIdSchema } from './outside-card.ts'
import { InboxFileNameSchema } from './plan-inbox.ts'
import { UtcStampSchema } from './primitives.ts'

/**
 * **What a #plan born from outside text says of itself, once, with its create** (SCAN-2, D-1262) — never a column of the card:
 * the route takes it out and writes it as the plan's `outside_cards` row, in the create's own transaction.
 *
 * - `PLAN_BLOCK`: a block he pasted, grammar version 1 or 2. `PLAN_FILE`: a file of the plan folder, version 2 alone (it names
 *   its login), and the file, whose row of `plan_inbox` the same transaction marks TAKEN. `SCAN_LOG` is SCAN-3's and is
 *   refused here.
 * - The clocks and the age are the text's, kept and never judged: **no age refuses a save** (R4). An age with no read behind
 *   it is refused, as the table refuses it, so it can never be a 500.
 */
const FROM_TEXT = {
  block_sha256: BlockShaSchema,
  scan_id: ScanIdSchema.nullable().default(null),
  read_written_broker: OUTSIDE_CLOCKS.read_written_broker.default(null),
  read_tick_broker: OUTSIDE_CLOCKS.read_tick_broker.default(null),
  m1_closed_broker: OUTSIDE_CLOCKS.m1_closed_broker.default(null),
  m5_closed_broker: OUTSIDE_CLOCKS.m5_closed_broker.default(null),
  chat_clock: OUTSIDE_CLOCKS.chat_clock.default(null),
  age_seconds: OUTSIDE_CLOCKS.age_seconds.default(null),
  seen_at: UtcStampSchema,
}

export const CardOutsideSchema = z.discriminatedUnion('source', [
  z.strictObject({ source: z.literal('PLAN_BLOCK'), format_version: z.union([z.literal(1), z.literal(2)]), ...FROM_TEXT }),
  z.strictObject({ source: z.literal('PLAN_FILE'), format_version: z.literal(2), ...FROM_TEXT, inbox_file: InboxFileNameSchema }),
]).refine((outside) => outside.age_seconds === null || outside.read_written_broker !== null, { path: ['age_seconds'], message: 'an age is measured from the read it names' })
export type CardOutside = z.infer<typeof CardOutsideSchema>
/** As a form sends it: what the text did not name is left out. */
export type CardOutsideInput = z.input<typeof CardOutsideSchema>

/** Create only (`CREATE_ONLY_KEYS`): the patch knows no such key. */
export const CARD_OUTSIDE = { outside: CardOutsideSchema.optional() }

/** **One kind and one provenance**: only a plan (the registry's `isClosable`) is born from a block, and never from a shadow signal as well. */
export function refuseOutsideIn(input: { readonly kind: CardKindId; readonly outside?: CardOutside | undefined; readonly signal_id?: string | undefined }, ctx: z.RefinementCtx): void {
  if (input.outside === undefined) return
  if (!isClosable(input.kind)) ctx.addIssue({ code: 'custom', path: ['outside'], message: 'only a plan is made from a plan block' })
  if (input.signal_id !== undefined) ctx.addIssue({ code: 'custom', path: ['outside'], message: 'a plan is made from a block or from a shadow signal, never both' })
}

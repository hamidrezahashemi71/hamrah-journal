import { z } from 'zod'

import { AgeSecondsSchema, BlockShaSchema } from './outside-card.ts'
import { IdSchema, UtcStampSchema } from './primitives.ts'

/**
 * **One file of the plan folder, and what became of it** (`plan_inbox`, migration 0098, SCAN-2, D-1261) — so a file is read
 * again only when it changes, and a block is offered once. **Every CHECK of 0098's third table, mirrored** (D-087); the
 * name's one suffix and the symbol's length are the reader's own, stricter than the table, and the reader takes no other name.
 *
 * A TAKEN row with no card is whole: its card was removed since, and the block is still never offered again.
 */
export const INBOX_STATES = ['READY', 'SEEN_BEFORE', 'REFUSED', 'OTHER_LOGIN', 'LAPSED', 'TAKEN', 'DISMISSED'] as const
export type InboxState = (typeof INBOX_STATES)[number]

/** The states in which a block has been offered: one row each per account (`uq_plan_inbox_block`). */
export const OFFERED_STATES = ['READY', 'TAKEN', 'DISMISSED', 'LAPSED'] as const satisfies readonly InboxState[]
export const wasOffered = (state: InboxState): boolean => (OFFERED_STATES as readonly InboxState[]).includes(state)

/** `plan-<YYYYMMDD>-<HHMMSS>-<SYMBOL>[-<n>].txt`, and no other name: a name, never a path. */
export const InboxFileNameSchema = z.string().regex(/^plan-\d{8}-\d{6}-[A-Z0-9._]{1,32}(?:-\d{1,3})?\.txt$/, 'expected a plan file’s name')

// eslint-disable-next-line no-control-regex -- the rule IS "no C0 control", as the CHECK's GLOB class and its NUL test
const REFUSAL = /^[^\u0000-\u001F\p{Cs}]{1,300}$/u

export const PlanInboxRowSchema = z.strictObject({
  file_name: InboxFileNameSchema,
  size_bytes: z.int().min(0),
  /** Whole milliseconds: a file's own time has a fraction, which the writer drops. */
  mtime_ms: z.int(),
  block_sha256: BlockShaSchema.nullable(),
  state: z.enum(INBOX_STATES),
  /** Why, in the journal's own words — with REFUSED, and only with it. */
  refusal: z.string().regex(REFUSAL, 'expected a line of 1 to 300 characters with no control character').nullable(),
  age_seconds: AgeSecondsSchema.nullable(),
  seen_at: UtcStampSchema,
  card_id: IdSchema.nullable(),
  /** Null until the block's login names an account: the folder serves them all. */
  account_id: IdSchema.nullable(),
}).superRefine((row, ctx) => {
  const say = (path: string, message: string): void => { ctx.addIssue({ code: 'custom', path: [path], message }) }
  if (row.account_id === null && row.state !== 'REFUSED' && row.state !== 'OTHER_LOGIN') say('account_id', 'a block read whole belongs to an account')
  if ((row.state === 'REFUSED') !== (row.refusal !== null)) say('refusal', 'a refused file says why, and no other does')
  if (row.block_sha256 === null && row.state !== 'REFUSED') say('block_sha256', 'a block read whole has its identity')
  if (row.age_seconds !== null && row.block_sha256 === null) say('age_seconds', 'only a block that was read has an age')
  if (row.card_id !== null && row.state !== 'TAKEN') say('card_id', 'only a taken block made a card')
})
export type PlanInboxRow = z.infer<typeof PlanInboxRowSchema>

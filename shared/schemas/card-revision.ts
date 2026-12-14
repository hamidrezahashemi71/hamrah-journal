import { z } from 'zod'

import { IdSchema, UtcInstantSchema } from './primitives.ts'

/**
 * **A card's edit history, one row per save that changed something** (FIELD-1E, migration 0037, D-602).
 *
 * `seq` 0 is the card's creation and holds its first values; every later row holds only what that save changed. Who
 * made the change is the `actor`: «دستی» (`owner`, his form and his presses), «همگام‌سازی» (`sync`, the day sync and the
 * automatic recording), «بازیابی» (`restore`, a revision 0 a restore had to supply) and «سامانه» (`system`, the 0037
 * backfill and the automatic screenshots). Read-only (SPEC §2, D-601), with exactly one exception: the undo of an account's LAST
 * bulk change of plays puts back the play of the cards that change wrote (D-1189) — no other column, no other change.
 */
export const REVISION_ACTORS = ['owner', 'sync', 'restore', 'system'] as const
export const RevisionActorSchema = z.enum(REVISION_ACTORS)
export type RevisionActor = z.infer<typeof RevisionActorSchema>

/** A value as the card held it — a column's own value, the JSON columns as their object or list. */
export const RevisionValueSchema = z.json()
export type RevisionValue = z.infer<typeof RevisionValueSchema>

/** One changed field. `from` is null on revision 0, and for a field that was empty. */
export const RevisionChangeSchema = z.strictObject({
  field: z.string().min(1),
  from: RevisionValueSchema,
  to: RevisionValueSchema,
})
export type RevisionChange = z.infer<typeof RevisionChangeSchema>

/**
 * An image added or removed: its path in `data/media/`, and the name it was pasted or dropped with — what «تصویر حذف شد»
 * names, since a removed image's file is gone (rule 5) and its path is a generated id (owner's answer to Q2).
 */
export const RevisionImageSchema = z.strictObject({ path: z.string().min(1), name: z.string().nullable() })
export type RevisionImage = z.infer<typeof RevisionImageSchema>

/**
 * **The mark of a bulk change** (0092, SETUP-BULK-1, D-1186): the action's id on every row it and its undo wrote, and which of
 * the two a row is. The id in exactly the shape the table's CHECK takes — lower case, never `IdSchema`, whose `z.uuid()` takes
 * an upper-case one the table then refuses.
 */
export const BatchIdSchema = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/, 'a bulk change is named by a lower-case uuid')
export const BatchRoleSchema = z.enum(['CHANGE', 'UNDO'])
export interface RevisionBatch {
  readonly id: string
  readonly role: z.infer<typeof BatchRoleSchema>
}

/**
 * What a bulk change's row must hold: a change of the play — the one change a batch can be undone by. One predicate for the
 * writer (`appendRevision`) and a backup's pre-flight (`revisionIssues`): a row the writer let through and the pre-flight
 * refused would stop every backup, for a backup is judged as it is taken (data-integrity-reviewer, M1).
 */
export const changesThePlay = (changes: readonly RevisionChange[]): boolean => changes.some((change) => change.field === 'setup_id')

export const CardRevisionSchema = z
  .strictObject({
    id: z.int().positive(),
    card_id: IdSchema,
    at: UtcInstantSchema,
    actor: RevisionActorSchema,
    changes: z.array(RevisionChangeSchema),
    images_added: z.array(RevisionImageSchema),
    images_removed: z.array(RevisionImageSchema),
    seq: z.int().nonnegative(),
    // 0092: null on every row that is no bulk change's — and on every row of a file from before it, which names neither.
    batch_id: BatchIdSchema.nullable().default(null),
    batch_role: BatchRoleSchema.nullable().default(null),
  })
  .refine((row) => row.seq === 0 || row.changes.length + row.images_added.length + row.images_removed.length > 0, {
    message: 'a revision after the creation holds at least one change',
    path: ['changes'],
  })
export type CardRevision = z.infer<typeof CardRevisionSchema>

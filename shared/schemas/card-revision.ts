import { z } from 'zod'

import { IdSchema } from './primitives.ts'

/**
 * **A card's edit history, one row per save that changed something** (FIELD-1E, migration 0037, D-602).
 *
 * `seq` 0 is the card's creation and holds its first values; every later row holds only what that save changed. Who
 * made the change is the `actor`: «دستی» (`owner`, his form and his presses), «همگام‌سازی» (`sync`, the day sync and the
 * automatic recording), «بازیابی» (`restore`, a revision 0 a restore had to supply) and «سامانه» (`system`, the 0037
 * backfill and the automatic screenshots). Read-only: nothing ever puts a value back from here (SPEC §2, D-601).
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

/** An instant in UTC, as 0037's CHECK holds it: `…Z`. */
const UtcInstantSchema = z.iso.datetime({ offset: false })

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
  })
  .refine((row) => row.seq === 0 || row.changes.length + row.images_added.length + row.images_removed.length > 0, {
    message: 'a revision after the creation holds at least one change',
    path: ['changes'],
  })
export type CardRevision = z.infer<typeof CardRevisionSchema>

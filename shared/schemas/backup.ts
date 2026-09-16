import { z } from 'zod'

import { planLinkRefusal } from '../card-kinds/link.ts'
import { AccountSchema } from './account.ts'
import { CardSchema } from './card.ts'
import { CardImageSchema, type CardImage } from './card-image.ts'
import { IsoInstantSchema } from './primitives.ts'

/**
 * The backup file: `journal.json`, the whole journal as rows.
 *
 * **Rows, and nothing derived.** No balances, no month summaries, no day counts — every one of
 * those is computed from the rows on demand (D-003), so writing them here would be inventing a
 * second copy of a number the app deliberately never stores. A backup that carried a balance
 * would also be the one place that number could be *wrong*.
 *
 * Image **metadata** lives here; the image bytes do not. JSON cannot hold them, so a backup is a
 * folder — this file beside a `media/` subtree carrying every file these rows point at. That is
 * not a convenience: a restore that put back rows pointing at files nobody copied would look
 * exactly like a restore that worked, and ARCHITECTURE.md §5's rule that a row must never point
 * at a file that does not exist applies on the way back in as much as on the way out.
 */

/**
 * Bumped only when an old file can no longer be read by the current code.
 *
 * It is a `literal`, so a future format is *refused* rather than half-understood. That is the
 * right direction for a restore: reading six of a stranger's eight fields and silently dropping
 * two is how a backup quietly becomes a data-loss event.
 */
export const BACKUP_FORMAT_VERSION = 1

/**
 * **What took the backup** (14d). The picker says "automatic" or "manual" beside each one, and the panel says
 * when the last automatic one ran — neither is answerable from a timestamp.
 *
 * Optional, so `format_version` stays 1 by the rule above: every file written before 14d still reads, and a
 * file with no trigger was taken by the button, because nothing else took one then. In the file rather than
 * in the folder name: a suffix would sort `backup-…Z-daily` after a `backup-…Z` taken later in the same
 * second, and the name is the sort key.
 */
export const BackupTriggerSchema = z.enum(['manual', 'daily', 'pre-restore'])
export type BackupTrigger = z.infer<typeof BackupTriggerSchema>

const BackupShapeSchema = z.strictObject({
  format_version: z.literal(BACKUP_FORMAT_VERSION),
  /** When the backup was taken — the instant, with its offset, exactly as a row carries one. */
  created_at: IsoInstantSchema,
  trigger: BackupTriggerSchema.optional(),
  accounts: z.array(AccountSchema),
  cards: z.array(CardSchema),
  card_images: z.array(CardImageSchema),
})

/**
 * The shape, plus the three references that hold the journal together.
 *
 * SQLite would catch every one of these itself — the foreign keys are real and `PRAGMA
 * foreign_keys` is on for every connection (D-…, `openDb`) — so why check here as well?
 *
 * Because of *when*. The restore copies image files into the media root **before** it opens the
 * transaction that inserts the rows, because a row must never point at a file that is not there
 * yet. If the first thing to notice a dangling `card_id` is the INSERT, the rows roll back and
 * the copied files do not: the journal is intact but the disk has gained litter, and the person
 * gets a `SQLITE_CONSTRAINT` string instead of a sentence. Refusing the file before anything is
 * touched is the difference between "that backup is damaged" and "something went wrong".
 */
export const BackupSchema = BackupShapeSchema.superRefine((backup, ctx) => {
  /**
   * Duplicate ids, checked **here** rather than left to the primary key.
   *
   * SQLite would refuse them — but only at step 4, inside the transaction, by which point the
   * restore has already copied image files onto the disk. The rows roll back and the copies are
   * swept, so nothing is lost; what breaks is the promise this file's own header makes, that
   * nothing is touched until validation passes. And the person gets a raw
   * `SQLITE_CONSTRAINT_PRIMARYKEY` string rather than a sentence saying their backup is damaged.
   *
   * `data-integrity-reviewer` found this: the referential checks below were written and the
   * uniqueness ones were not, which made "validate everything first" true of three relationships
   * and false of three others.
   */
  for (const [table, rows] of [
    ['accounts', backup.accounts],
    ['cards', backup.cards],
    ['card_images', backup.card_images],
  ] as const) {
    const seen = new Set<string>()
    rows.forEach((row: { id: string }, index: number) => {
      if (seen.has(row.id)) {
        ctx.addIssue({
          code: 'custom',
          path: [table, index, 'id'],
          message: `${table} contains ${row.id} twice — this backup is damaged`,
        })
      }
      seen.add(row.id)
    })
  }

  const accountIds = new Set(backup.accounts.map((account) => account.id))
  const cardIds = new Set(backup.cards.map((card) => card.id))

  backup.cards.forEach((card, index) => {
    if (!accountIds.has(card.account_id)) {
      ctx.addIssue({
        code: 'custom',
        path: ['cards', index, 'account_id'],
        message: `card ${card.id} belongs to account ${card.account_id}, which is not in this backup`,
      })
    }
  })

  /**
   * **The link from a trade to its plan**, judged by the same rule the repository applies (D-091).
   *
   * Added on 11c′ with the link itself. Without it a hand-damaged file whose trade points at a
   * missing plan, a note, or another account's plan would be refused at step 4 — after the files
   * were copied — as a raw constraint string, or as a `CardLinkRefused` mid-transaction. Same *when*
   * argument as the references above.
   */
  const cardsById = new Map(backup.cards.map((card) => [card.id, card]))
  backup.cards.forEach((card, index) => {
    if (card.from_plan_card_id === null) return
    const refusal = planLinkRefusal(card, cardsById.get(card.from_plan_card_id) ?? null)
    if (refusal !== null) {
      ctx.addIssue({
        code: 'custom',
        path: ['cards', index, 'from_plan_card_id'],
        message: `card ${card.id}: ${refusal} — this backup is damaged`,
      })
    }
  })

  backup.card_images.forEach((image, index) => {
    if (!cardIds.has(image.card_id)) {
      ctx.addIssue({
        code: 'custom',
        path: ['card_images', index, 'card_id'],
        message: `image ${image.id} belongs to card ${image.card_id}, which is not in this backup`,
      })
    }
  })
})

export type Backup = z.infer<typeof BackupSchema>

/**
 * Every media path a set of image rows points at, `thumb_path` included, with nulls dropped.
 *
 * Takes the rows rather than a whole `Backup` because the restore needs this for two different
 * sets — the backup's images and the journal's current ones — in order to compute which files it
 * may sweep. Having one of those go through a different code path is precisely how the two lists
 * would come to disagree.
 *
 * And they must not disagree, in four places: what the backup writer copies out, what the restore
 * validator insists is present, what the restore copies in, and what the sweep may delete. A
 * version that copied `file_path` but not `thumb_path` would restore and render — from the
 * originals — and nobody would notice the thumbnails had gone until a month page started
 * decoding full-size screenshots.
 */
export function mediaPathsOf(images: readonly CardImage[]): string[] {
  return images.flatMap((image) =>
    image.thumb_path === null ? [image.file_path] : [image.file_path, image.thumb_path],
  )
}

import path from 'node:path'

import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'
import { z } from 'zod'

import { copyPayloadOf, isCopyable } from '../../shared/card-kinds/copy.ts'
import { getCardKind } from '../../shared/card-kinds/index.ts'
import type { CardImage } from '../../shared/schemas/card-image.ts'
import { CardSchema, type Card } from '../../shared/schemas/card.ts'
import { IdSchema, LocalDaySchema } from '../../shared/schemas/primitives.ts'
import { nowIsoWithOffset } from '../../shared/time.ts'
import type { Db } from '../db/connection.ts'
import { occurredAtOn } from '../domain/occurred-at-on.ts'
import { nextSortIndex } from '../domain/ordering.ts'
import { copyMediaFile, deleteMediaFiles, MediaFileMissing, mediaRelativePath } from '../media/storage.ts'
import * as accounts from '../repository/accounts.ts'
import { createCardImage, listImagesByCard } from '../repository/card-images.ts'
import { BY_OWNER, latestRevisionId } from '../repository/card-revisions.ts'
import { createCard, getCard, getMaxSortIndex } from '../repository/cards.ts'
import { WriteRefused } from '../repository/refusals.ts'

/**
 * **Paste a copied card as a new one** (UX-4, D-469 … D-471) — `POST /api/cards/:id/copy`, to any day of any account.
 *
 * The copy is a card of its own: a new row, and **a new file for every image**, so deleting or destroying either card
 * never touches the other, and a backup carries the copy like any card. It moves no money, balance or link: only a
 * kind the registry calls copyable is taken, and such a kind declares none of those (`card-kinds/index.test.ts`).
 *
 * Mounted from `deleted-cards.ts`, because `app.ts` sits at its line ceiling (D-215's reason).
 */

/** A paste the journal refuses, in a sentence — a 400 through `WriteRefused` (D-025). */
export class CardCopyRefused extends WriteRefused {
  override readonly name = 'CardCopyRefused'
}

export interface CardCopyRequest {
  sourceId: string
  accountId: string
  day: string
  /** The instant of the paste: the new rows' `created_at`, and the month the new files are filed under. */
  at: string
  newId: () => string
}

export interface CardCopy {
  card: Card
  images: CardImage[]
}

/**
 * Copy one live card into `accountId` on `day`, or answer null when the source is not there — deleted, destroyed, or
 * never was.
 *
 * **Files first, then the rows, in one transaction** (ARCHITECTURE.md §5's way in, as an upload does it): a row must
 * never point at a file that is not there yet. Whatever throws — a missing source file, a refused row — every file
 * this call wrote is unlinked before the error leaves, so a failed paste leaves the disk and the table as it found them.
 *
 * What the copy carries is the registry's to say (`copyPayloadOf`); this function names no kind and none of its columns.
 */
export function copyCard(db: Db, mediaRoot: string, { sourceId, accountId, day, at, newId }: CardCopyRequest): CardCopy | null {
  const source = getCard(db, sourceId)
  if (source === null) return null
  const definition = getCardKind(source.kind)
  if (!isCopyable(source.kind)) throw new CardCopyRefused(`a ${definition.hashtag} card cannot be copied`)

  const from = accounts.getAccount(db, source.account_id)
  if (from === null || accounts.getAccount(db, accountId) === null) throw new CardCopyRefused('that account is no longer in the journal')

  const card = CardSchema.parse({
    timeframe: null,
    profit_minor: null,
    loss_minor: null,
    ...copyPayloadOf(source),
    body_marks: source.body_marks, // his marks with his text, which the copy carries verbatim (READ-1)
    body_blocks: source.body_blocks, // and what his paragraphs are, an editor kind's (NOTE-1A)
    id: newId(),
    account_id: accountId,
    day,
    kind: source.kind,
    occurred_at: occurredAtOn(day, source.occurred_at),
    // The account's name as it is now and the source's own day: a snapshot, not a link (D-468).
    copied_from_account: from.name,
    copied_from_day: source.day,
    sort_index: nextSortIndex(getMaxSortIndex(db, accountId, day)),
    created_at: at,
    updated_at: at,
  })

  // Each source image beside the row its copy will be: the same picture, order and measurements under a new id.
  const pairs = (definition.hasImages ? listImagesByCard(db, source.id) : []).map((original) => {
    const id = newId()
    const copy: CardImage = {
      ...original,
      id,
      card_id: card.id,
      // Each extension from the stored path it copies: a thumbnail's type is in no column, and the server cannot
      // make one (D-050).
      file_path: mediaRelativePath(id, path.extname(original.file_path), at),
      thumb_path: original.thumb_path === null ? null : mediaRelativePath(`${id}-t`, path.extname(original.thumb_path), at),
      created_at: at,
    }
    return { original, copy }
  })

  const written: string[] = []
  try {
    for (const { original, copy } of pairs) {
      copyMediaFile(mediaRoot, original.file_path, copy.file_path)
      written.push(copy.file_path)
      if (original.thumb_path !== null && copy.thumb_path !== null) {
        copyMediaFile(mediaRoot, original.thumb_path, copy.thumb_path)
        written.push(copy.thumb_path)
      }
    }
    // His paste is his card's creation: revision 0 by `owner`, its images joined to it (FIELD-1E, D-604).
    const write = db.transaction(() => {
      const created = createCard(db, card, BY_OWNER)
      const join = { ...BY_OWNER, join: latestRevisionId(db, created.id) }
      return { card: created, images: pairs.map(({ copy }) => createCardImage(db, copy, join)) }
    })
    return write()
  } catch (cause: unknown) {
    deleteMediaFiles(mediaRoot, written)
    if (cause instanceof MediaFileMissing) throw new CardCopyRefused('an image of that card is missing from disk, so the card was not copied')
    throw cause
  }
}

export interface CardCopyRouteDeps {
  db: Db
  now: () => Date
  newId: () => string
  mediaRoot: string
}

const notFound = { error: 'not found' } as const

/** Where a copy goes. The card, its text and its images are the server's to read — a client names only the target. */
const CopyTargetSchema = z.strictObject({ account_id: IdSchema, day: LocalDaySchema })

export function cardCopyRoutes({ db, now, newId, mediaRoot }: CardCopyRouteDeps) {
  return new Hono().post('/cards/:id/copy', zValidator('json', CopyTargetSchema), (c) => {
    const { account_id: accountId, day } = c.req.valid('json')
    const copied = copyCard(db, mediaRoot, { sourceId: c.req.param('id'), accountId, day, at: nowIsoWithOffset(now()), newId })
    return copied === null ? c.json(notFound, 404) : c.json(copied, 201)
  })
}

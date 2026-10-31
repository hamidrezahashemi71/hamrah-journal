import { revisionOf } from '../../../../shared/card-revisions/header.ts'
import type { CardImage } from '../../../../shared/schemas/card-image.ts'
import { ClientRefusal } from '../../../app/errors.ts'
import { api } from '../../../app/rpc.ts'
import { unwrap } from '../../../app/useResource.ts'
import { IMAGES_WORDS } from './locale/index.ts'
import { finalOrder, planCommit, type PendingImage, type StagedImage } from './staged.ts'
import { announceDayChanged } from '../../../app/dayChanged.ts'

/**
 * Every image request the client makes — the counterpart to `cards/api.ts`.
 *
 * The upload goes through `fetch` rather than the typed client: the body is `FormData`, and
 * Hono's RPC client types a JSON contract. The URL is still the one the route declares, and the
 * integration tests cover the route itself.
 */

/** The image written, and the revision it landed in — the next of the same save joins it (FIELD-1E, D-604). */
export interface UploadedImage {
  image: CardImage
  revision: number | null
}

export async function uploadCardImage(cardId: string, pending: PendingImage, revision: number | null = null): Promise<UploadedImage> {
  const form = new FormData()
  form.append('file', pending.file)
  if (pending.thumbnail !== null) {
    // The name matters only as a label; the server names the stored file itself (§5).
    form.append('thumb', pending.thumbnail, 'thumb.webp')
  }
  if (pending.width > 0) form.append('width', String(pending.width))
  if (pending.height > 0) form.append('height', String(pending.height))
  form.append('original_name', pending.file.name)
  if (revision !== null) form.append('revision_id', String(revision))

  const response = await fetch(`/api/cards/${cardId}/images`, { method: 'POST', body: form })
  if (!response.ok) {
    // The server's own sentence — it names the file and says what was wrong with it (D-025), in English (D-159).
    // Without one, the client's own, in the language in force (12b-3).
    const body = (await response.json().catch(() => null)) as { error?: string } | null
    if (body?.error !== undefined) throw new Error(body.error)
    throw ClientRefusal.of(IMAGES_WORDS, (words) => words.notice.attach)
  }
  announceDayChanged()
  return { image: (await response.json()) as CardImage, revision: revisionOf(response.headers) ?? revision }
}

/**
 * Delete one image. **A 404 counts as success.**
 *
 * DELETE is idempotent by nature and this one has to be, because a commit can be retried: if the
 * delete landed and a later upload in the same save failed, the next attempt asks again for an
 * image that is already gone. Treating that as an error would make the retry impossible to
 * complete — and the desired state, which is "this image is not on the card", already holds.
 */
export async function deleteCardImage(id: string, revision: number | null = null): Promise<number | null> {
  const query = revision === null ? {} : { revision_id: String(revision) }
  const response = await api.api.images[':id'].$delete({ param: { id }, query })
  if (response.status === 404) return revision
  await unwrap(response)
  announceDayChanged()
  return revisionOf(response.headers) ?? revision
}

export async function reorderCardImages(cardId: string, ids: string[]): Promise<CardImage[]> {
  return unwrap<CardImage[]>(
    await api.api.cards[':id'].images.order.$patch({ param: { id: cardId }, json: { ids } }),
  )
  announceDayChanged()
}

/**
 * Make the stored images match what is on screen.
 *
 * The order is deliberate. **Deletes first**, so that removing an image and adding another does
 * not briefly hold both — and so a card that was emptied is empty before anything is appended.
 * **Then uploads, one at a time in list order**, because the server assigns `sort_index` by
 * appending: sending them in parallel would let them land in whatever order they finished, which
 * is the one thing the user can see and did not ask for. **Then the reorder, only if the plan
 * says the result would differ** — pasting screenshots onto the end, which is most saves, needs
 * no request at all.
 *
 * A failure anywhere propagates: the caller keeps the dialog open with the message and the strip
 * intact, so nothing pasted is lost (UX rule 4).
 *
 * **And because it keeps the dialog open, this has to be resumable.** None of it is in a
 * transaction — it cannot be, it is N HTTP requests — so a failure part way through leaves real
 * work done on the server. `onUploaded` is called after each success so the caller can mark that
 * file as landed; the next attempt then re-plans against the new state and sends only what is
 * still outstanding. Without it, pressing Save twice uploads the first screenshot twice and
 * abandons the first copy as an orphan row with a file behind it (SPEC.md §5).
 */
export async function commitImages(
  cardId: string,
  staged: readonly StagedImage[],
  original: readonly CardImage[],
  onUploaded: (key: string, image: CardImage) => void,
  saveRevision: number | null = null,
): Promise<void> {
  const commit = planCommit(staged, original)
  // Each request names the save's revision and answers with the one it landed in, for the next (FIELD-1E, D-604).
  let revision = saveRevision

  for (const id of commit.deletedIds) {
    revision = await deleteCardImage(id, revision)
  }

  const uploadedIds = new Map<string, string>()
  for (const pending of commit.uploads) {
    const uploaded = await uploadCardImage(cardId, pending, revision)
    revision = uploaded.revision
    const image = uploaded.image
    uploadedIds.set(pending.key, image.id)
    onUploaded(pending.key, image)
  }

  const order = finalOrder(staged, uploadedIds)
  if (commit.reordered && order.length > 0) {
    await reorderCardImages(cardId, order)
  }
}

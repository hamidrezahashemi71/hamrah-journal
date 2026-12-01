import type { CardImage } from '../../../../shared/schemas/card-image.ts'
import { ClientRefusal } from '../../../app/errors.ts'
import { IMAGES_WORDS } from './locale/index.ts'

/**
 * What the image strip is showing while a card is being written.
 *
 * **One list describes the desired final state**, holding two kinds of entry: images the card
 * already has, and files that have not been uploaded yet. Creating a card simply starts with no
 * existing entries — which is why nothing below, and nothing in the commit that follows, ever
 * branches on "is this a new card or an edit".
 *
 * Everything here is pure and works on plain values, so the ordering rules are tested without a
 * DOM, a fetch or a card. The impure parts — object URLs, the network — live in the hook.
 */

/** An image already stored on the server. */
export interface KeptImage {
  readonly key: string
  readonly state: 'kept'
  readonly image: CardImage
}

/** A file chosen or pasted in this editing session, not yet uploaded. */
export interface PendingImage {
  readonly key: string
  readonly state: 'pending'
  readonly file: File
  /** An object URL for the preview. The hook owns revoking it. */
  readonly previewUrl: string
  /** From the thumbnail pass, so the strip can reserve the right box before it paints. */
  readonly width: number
  readonly height: number
  /** The ~400px WebP the browser made (D-050), uploaded beside the original. */
  readonly thumbnail: Blob | null
}

/**
 * A file whose place in the strip is taken, still being measured and thumbnailed (11e, D-137).
 *
 * **The slot is the fix.** A paste used to join the list only when its thumbnail pass resolved, so
 * the list held *completion* order: a large chart pasted first and a small one second went in, uploaded
 * and stored second-first, with nothing on screen to say so. The paste event is the one moment the
 * order is known for certain, so the place is reserved then, and the measurement fills it later.
 */
export interface MeasuringImage {
  readonly key: string
  readonly state: 'measuring'
}

export type StagedImage = KeptImage | PendingImage | MeasuringImage

/** The images a card already has, in the order the server returned them. */
export function stageExisting(images: readonly CardImage[]): StagedImage[] {
  return images.map((image) => ({ key: image.id, state: 'kept', image }))
}

/** Take a place on the end for each new file, in the order they arrived — paste order is meaningful. */
export function reserve(staged: readonly StagedImage[], keys: readonly string[]): StagedImage[] {
  return [...staged, ...keys.map((key) => ({ key, state: 'measuring' as const }))]
}

/**
 * Put a measured file into the place reserved for it — wherever that place now is, since he may have
 * moved it. A place that was removed while measuring stays removed.
 */
export function fill(staged: readonly StagedImage[], measured: PendingImage): StagedImage[] {
  return staged.map((entry) => (entry.key === measured.key && entry.state === 'measuring' ? measured : entry))
}

/** Whether any file is still being measured — a list a commit must not be planned from. */
export function isMeasuring(staged: readonly StagedImage[]): boolean {
  return staged.some((entry) => entry.state === 'measuring')
}

export function removeAt(staged: readonly StagedImage[], index: number): StagedImage[] {
  return staged.filter((_, at) => at !== index)
}

/**
 * Turn a pending file into a kept image, in place, once the server has taken it.
 *
 * **This is what makes a retry safe.** A save is a card write followed by N uploads, none of it in
 * a transaction, so a failure half way leaves some images already on the server. The dialog stays
 * open on purpose — UX rule 4, so nothing typed or pasted is lost — which means the next thing
 * that happens is the user pressing Save again. Without this, that second attempt re-uploads
 * every file including the ones that already landed, and the first copies become orphan rows with
 * files behind them: exactly the "any orphan row or file is a bug" case in SPEC.md §5.
 *
 * Marking as we go turns the commit into a resumable one: each retry sends only what is still
 * outstanding.
 */
export function markUploaded(
  staged: readonly StagedImage[],
  key: string,
  image: CardImage,
): StagedImage[] {
  return staged.map((entry) =>
    entry.key === key ? { key: image.id, state: 'kept' as const, image } : entry,
  )
}

/**
 * Move one image left or right — the reorder affordance (SPEC.md §2).
 *
 * Buttons first, ruled by `scope-warden` on day 8: keyboard-accessible for free, which UX rule 2 asks
 * for. Since UX-12 item 6 a drag of the thumbnail is the same move by the hand's way (`dropOf`); the
 * buttons stay the keyboard's and the touch's.
 *
 * A move off either end is a no-op returning the SAME array, not a copy. That is load-bearing:
 * the strip renders a disabled button at each end, and a caller that ignores the disabled state
 * still cannot make React re-render for a move that did not happen.
 */
export function moveBy(staged: readonly StagedImage[], index: number, delta: number): StagedImage[] {
  const target = index + delta
  if (index < 0 || index >= staged.length || target < 0 || target >= staged.length) {
    return staged as StagedImage[]
  }

  const next = [...staged]
  const [moved] = next.splice(index, 1)
  if (moved !== undefined) next.splice(target, 0, moved)
  return next
}

/**
 * **The move a dropped thumbnail asks for** (UX-12 item 6) — `data` is the place it was dragged from, as the drag carries
 * it; `to` the place of the thumbnail it was dropped on, which it takes. Null for a drop on itself, and for anything that
 * is not a place of this strip: the browser hands over whatever text a drag holds.
 */
export function dropOf(data: string, to: number, count: number): { readonly index: number; readonly delta: number } | null {
  const index = /^\d+$/.test(data) ? Number(data) : -1
  return index < 0 || index >= count || index === to ? null : { index, delta: to - index }
}

/**
 * **Whether a reorder has given «عکس N» in the text another meaning** (UX-12 item 5): a stored picture that is still here
 * wears another number than it is stored with. What was pasted and not yet saved has no stored number to differ from.
 */
export function renumbered(staged: readonly StagedImage[], saved: readonly CardImage[]): boolean {
  return saved.some((image, at) => {
    const now = staged.findIndex((entry) => entry.state === 'kept' && entry.image.id === image.id)
    return now !== -1 && now !== at
  })
}

/**
 * What has to happen on the server to make the stored images match this list.
 *
 * Deletes are computed against what the card *had*, so an image removed from the strip and never
 * put back is the only thing that gets deleted — and an image that was removed and re-added is
 * correctly left alone rather than deleted and re-uploaded.
 */
export interface ImageCommit {
  /** Ids to DELETE: on the card, no longer in the list. */
  readonly deletedIds: string[]
  /** Files to upload, in list order, so `sort_index` comes out right without a reorder. */
  readonly uploads: PendingImage[]
  /**
   * Whether the kept images need an explicit reorder.
   *
   * Uploading appends, so if the kept images are still in their original relative order and every
   * pending one is at the end, the server already produces this list. Saying so lets the common
   * case — paste two screenshots, save — skip a request entirely.
   */
  readonly reordered: boolean
}

export function planCommit(
  staged: readonly StagedImage[],
  original: readonly CardImage[],
): ImageCommit {
  // Unreachable from the form, which waits for every measurement before it commits (`settled`). A
  // throw rather than a silent skip, because skipping is exactly how a pasted screenshot was lost.
  if (isMeasuring(staged)) throw ClientRefusal.of(IMAGES_WORDS, (words) => words.notice.stillAdding)

  const keptIds = new Set(
    staged.filter((entry): entry is KeptImage => entry.state === 'kept').map((entry) => entry.image.id),
  )

  const survivingOriginalIds = original
    .map((image) => image.id)
    .filter((id) => keptIds.has(id))

  const stagedIds = staged.map((entry) => (entry.state === 'kept' ? entry.image.id : null))
  const keptInStagedOrder = stagedIds.filter((id): id is string => id !== null)

  // The order the server would land on by itself: survivors in their stored order, then the
  // uploads appended. Anything else needs the explicit PATCH.
  const pendingAreLast = stagedIds.slice(keptInStagedOrder.length).every((id) => id === null)
  const keptOrderUnchanged =
    keptInStagedOrder.length === survivingOriginalIds.length &&
    keptInStagedOrder.every((id, at) => id === survivingOriginalIds[at])

  return {
    deletedIds: original.map((image) => image.id).filter((id) => !keptIds.has(id)),
    uploads: staged.filter((entry): entry is PendingImage => entry.state === 'pending'),
    reordered: !(pendingAreLast && keptOrderUnchanged),
  }
}

/**
 * The ids, in the order shown, once the uploads have server ids.
 *
 * `uploadedIds` maps a pending entry's `key` to the id its row was given. A pending entry with no
 * mapping is dropped rather than sent as a blank, because the reorder route refuses a list that
 * is not exactly the card's images — and a request refused is a worse answer than an order that
 * covers what actually uploaded.
 */
export function finalOrder(
  staged: readonly StagedImage[],
  uploadedIds: ReadonlyMap<string, string>,
): string[] {
  return staged
    .map((entry) => (entry.state === 'kept' ? entry.image.id : uploadedIds.get(entry.key)))
    .filter((id): id is string => id !== undefined)
}

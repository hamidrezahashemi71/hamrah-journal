import { z } from 'zod'

import type { CardKindId } from '../../../shared/card-kinds/types.ts'

/**
 * What an unsaved card looks like between a reload and the next time the form opens. UX rule 4:
 * nothing is lost.
 *
 * Everything here is pure — the schema, the key, the decision about whether a draft may be used,
 * and the sentences shown about it. `localStorage` itself lives in `useCardDraft.ts`, exactly as
 * the staging rules live in `staged.ts` and the object URLs in `useStagedImages.ts`.
 *
 * ## A draft cannot contain images, and must say so
 *
 * Staged screenshots are `File` objects. They do not survive `JSON.stringify`, and at screenshot
 * sizes they have no business in `localStorage` even base64-encoded. So a draft is **text and
 * field values only** — and it records *how many* pending screenshots were on screen when it was
 * written, so that restoring it can say what did not come back.
 *
 * That sentence is the whole point. Silently restoring the words of an entry he had already
 * pasted three charts into is worse than restoring nothing: he does not notice until the card is
 * saved, by which time the clipboard has moved on and the charts are gone.
 *
 * ## And it is never a second source of truth
 *
 * `localStorage` is a convenience. Nothing outside the form that wrote a draft ever reads it — no
 * list, no page, no header. The moment something else did, this would be the state manager
 * SPEC.md §2 rules out, arriving through a side door.
 */

/**
 * Bumped when the stored shape changes — **or when what a stored value means does** — and an older
 * draft simply fails to parse and is discarded.
 *
 * **2, on 11c″.** A draft's `symbol` now records whether the card had a position (D-114). A version-1
 * draft of a words-only plan holds `XAUUSD` too, because the old form displayed it regardless, so
 * restoring one would give that plan a position he never chose. `data-integrity-reviewer` found it. A
 * version-1 draft cannot be read safely under the new meaning, so it is not read at all.
 */
export const DRAFT_VERSION = 2

/**
 * A stored draft, validated on the way back in.
 *
 * Parsed rather than cast, for the same reason rows are (D-019): this string came from outside the
 * program — an older version of the app, a half-written value, a person with devtools open — and a
 * shape that does not match must be dropped, not trusted into the form.
 */
const CardDraftSchema = z.strictObject({
  v: z.literal(DRAFT_VERSION),
  /** ISO-8601 with offset, so the notice can show the clock time he stopped typing at. */
  savedAt: z.string(),
  day: z.string(),
  instantDate: z.string(),
  time: z.string(),
  /**
   * The kind's own fields, raw — **as typed, not as parsed**. `"125.5"`, never `12550`.
   *
   * Restoring a parsed money value would put the display form of it back in the box, which is the
   * D-037 defect one level over: what he typed is what must come back, or the restored form
   * behaves differently from the one he left.
   */
  values: z.record(z.string(), z.string()),
  /** How many screenshots were staged and unsaved. Not the images — the count, for the sentence. */
  pendingImageCount: z.int().nonnegative(),
  /** The card's `updated_at` when this was written, or null for a card that did not exist yet. */
  cardUpdatedAt: z.string().nullable(),
})

export type CardDraft = z.infer<typeof CardDraftSchema>

/** The editable state a draft captures. What the form hands over, and gets back. */
export type DraftContent = Pick<
  CardDraft,
  'day' | 'instantDate' | 'time' | 'values' | 'pendingImageCount'
>

const KEY_PREFIX = `hamrah:card-draft:v${String(DRAFT_VERSION)}`

/**
 * Which card a draft belongs to: an existing card's id, or the kind a new one would be.
 *
 * The kind is in the key for new cards because it has to be — without it, a half-written Analysis
 * would be restored into the next new Note, dropping its text into a form with different fields.
 *
 * `from` is **what a new card was seeded from** — a plan's id when a trade is recorded from it, or a
 * MetaTrader ticket when a plan is filled from the terminal (day 18). Widened from "the plan it was
 * recorded from", and the widening is load-bearing rather than cosmetic:
 *
 * **A seeded form on the bare `new:<kind>` slot is silently overwritten by a stale draft.** `decideDraft`
 * restores unconditionally for any create, in an effect that runs *after* the seed's `useState`
 * initialisers — so an abandoned hand-written plan would replace every number the terminal supplied, with
 * only "restored" on screen to show for it. That is a fill that quietly reports the wrong entry, stop and
 * size, which is the most expensive thing this app could get wrong.
 */
/** The slot of a kind's slides (FAST-PLAN-1, D-1213): its own, so a plan begun in them never opens in the form, nor the form's in them. */
export const FAST_SLOT = 'fast'

export function draftSlot(cardId: string | undefined, kindId: CardKindId, from?: string): string {
  if (cardId !== undefined) return cardId
  return from === undefined ? `new:${kindId}` : `new:${kindId}:from:${from}`
}

/**
 * Account, the day the form opened on, and the slot.
 *
 * The *opening* day, not the editable day field: the key has to be stable for the life of the
 * form, or changing which tab a card is filed under would orphan the draft mid-sentence. It is in
 * the key at all so that starting a new Analysis on Tuesday does not restore the one abandoned on
 * Monday.
 */
export function draftKey(accountId: string, day: string, slot: string): string {
  return `${KEY_PREFIX}:${accountId}:${day}:${slot}`
}

/**
 * What may be done with a draft that was found.
 *
 * - `restore` — apply it; nothing on the server has moved under it.
 * - `offer`  — the card changed since this was written. Show server state, and let him choose.
 */
export type DraftDecision =
  | { readonly status: 'none' }
  | { readonly status: 'restore'; readonly draft: CardDraft }
  | { readonly status: 'offer'; readonly draft: CardDraft }

/**
 * **A restored draft must never overwrite newer server state.**
 *
 * The case: he edits a card, a reload happens with the draft unsaved, and in between the card
 * itself changed — a second tab, or the image half of a partly-failed save (D-057) writing the row
 * while the screenshots did not land. Applying the draft on top would silently revert whatever the
 * server now holds, and nothing on screen would say a word about it.
 *
 * So the draft carries the `updated_at` it was written against, and disagreement demotes it from
 * "restore" to "offer". Discarding it instead would be safe for the data and costs him his typing,
 * which is the thing drafts exist to prevent — so he is shown both and picks.
 *
 * A draft for a card that does not exist yet has nothing to conflict with and is always restored.
 * A draft that *claims* no card but is being read for one that exists is treated as a conflict:
 * the shapes should not disagree, and when they do the cautious branch is the correct one.
 */
export function decideDraft(
  draft: CardDraft | null,
  cardUpdatedAt: string | null,
): DraftDecision {
  if (draft === null) return { status: 'none' }
  if (cardUpdatedAt === null) return { status: 'restore', draft }
  if (draft.cardUpdatedAt === cardUpdatedAt) return { status: 'restore', draft }
  return { status: 'offer', draft }
}

/**
 * A comparable fingerprint of the user's actual work.
 *
 * Used to decide whether there is anything worth storing: if the form still matches the state it
 * opened in, the draft is deleted rather than written. That keeps an opened-and-abandoned dialog
 * from leaving a draft that greets him with a notice about nothing next time — and it means typing
 * a word and deleting it again correctly leaves no trace.
 *
 * `savedAt` and `cardUpdatedAt` are excluded on purpose: they are bookkeeping, and including the
 * timestamp would make every fingerprint unique, which is the bug this function prevents.
 */
export function draftFingerprint(content: DraftContent): string {
  return JSON.stringify([
    content.day,
    content.instantDate,
    content.time,
    Object.entries(content.values).sort(([a], [b]) => a.localeCompare(b)),
    content.pendingImageCount,
  ])
}

/** Validate a string pulled out of storage. Anything that does not parse is not a draft. */
export function parseDraft(raw: string | null): CardDraft | null {
  if (raw === null) return null

  try {
    const parsed: unknown = JSON.parse(raw)
    const result = CardDraftSchema.safeParse(parsed)
    return result.success ? result.data : null
  } catch {
    // Not JSON at all. Same answer: there is no usable draft here.
    return null
  }
}

export function serialiseDraft(content: DraftContent, savedAt: string, cardUpdatedAt: string | null): string {
  return JSON.stringify({ v: DRAFT_VERSION, savedAt, cardUpdatedAt, ...content } satisfies CardDraft)
}

/**
 * The sentence about screenshots that did not come back, or null when none were staged.
 *
 * Written as a plain statement of what happened and what to do, per UX rule 8 — not an apology,
 * and not a warning icon with no instruction attached.
 */
export function lostImagesNotice(pendingImageCount: number): string | null {
  if (pendingImageCount <= 0) return null
  if (pendingImageCount === 1) return 'One screenshot was not saved with this draft — paste it again.'
  return `${String(pendingImageCount)} screenshots were not saved with this draft — paste them again.`
}

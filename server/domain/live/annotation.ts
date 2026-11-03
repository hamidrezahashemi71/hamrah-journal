import type { RevisionActor, RevisionChange, RevisionImage, RevisionValue } from '../../../shared/schemas/card-revision.ts'

/**
 * **Whether one save of his is a moment of an open position** (LIVE-1, owner's rulings of 2026-11-02 14:35) — pure: the
 * route asks it inside the save's own transaction, with the revision that save just appended.
 *
 * A #live is born only when all four hold:
 * - **he** wrote it (`owner`) — a day sync, the guard's recording, an automatic screenshot, the SIM player and a restore
 *   are `sync`, `system` and `restore`, and never make one;
 * - the kind is one whose open position is annotated (`kindAnnotating` — the #trade; a #plan never);
 * - the position is **open** (`isOpenTrade`);
 * - the save **annotated** it: added text, changed a field, or pasted an image. An image removed and nothing else is
 *   not an annotation.
 *
 * Its body is the text he added (`addedText`); the rest of the event — fields and images — is read from the revision
 * the #live names, never copied.
 */
export interface AnnotationInput {
  readonly by: RevisionActor
  readonly annotated: boolean
  readonly open: boolean
  readonly revision: { readonly changes: readonly RevisionChange[]; readonly images_added: readonly RevisionImage[] }
}

export function liveAnnotationOf({ by, annotated, open, revision }: AnnotationInput): { readonly body: string } | null {
  if (by !== 'owner' || !annotated || !open) return null
  if (revision.changes.length === 0 && revision.images_added.length === 0) return null
  const text = revision.changes.find((change) => change.field === 'body')
  return { body: text === undefined ? '' : addedText(text.from, text.to) }
}

const asText = (value: RevisionValue): string => (typeof value === 'string' ? value : '')

/**
 * **What an edit of a text added** — the new text less what it kept at its start and its end, trimmed. Counted in code
 * points (`Array.from`), so an emoji or a ZWNJ-joined Farsi word is never cut in two. A line appended under his notes
 * is that line; a word changed in the middle is the new word; text only deleted adds nothing (`''`).
 */
export function addedText(from: RevisionValue, to: RevisionValue): string {
  const before = Array.from(asText(from))
  const after = Array.from(asText(to))
  let start = 0
  while (start < before.length && start < after.length && before[start] === after[start]) start += 1
  let end = 0
  while (end < before.length - start && end < after.length - start && before[before.length - 1 - end] === after[after.length - 1 - end]) end += 1
  return after.slice(start, after.length - end).join('').trim()
}

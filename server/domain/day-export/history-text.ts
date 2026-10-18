import { ACTOR_LABELS, IMAGE_LINE_LABELS, revisionFieldLabel } from '../../../shared/card-revisions/labels.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import type { CardRevision } from '../../../shared/schemas/card-revision.ts'

/**
 * **A card's «تاریخچهٔ تغییرات» in `day.md`** (FIELD-1E, his brief, D-607): one line per save after the creation, in
 * the order they happened — local time, who, and the names of the fields it changed, never their values. In Farsi, as
 * the card says it (owner's answer to Q6), from the one label table the card reads (`labels.ts`). Nothing for a card
 * never changed: revision 0 is the card itself, already written above.
 */
export function historyLines(card: Card, revisions: readonly CardRevision[], localTime: (at: string) => string): string[] {
  const edits = revisions.filter((revision) => revision.seq > 0).sort((a, b) => a.seq - b.seq)
  if (edits.length === 0) return []
  return [
    '#### تاریخچهٔ تغییرات',
    '',
    ...edits.map((revision) => `- ${localTime(revision.at)} · ${ACTOR_LABELS[revision.actor].fa} · ${changedNames(card, revision).join('، ')}`),
    '',
  ]
}

function changedNames(card: Card, revision: CardRevision): string[] {
  return [
    ...revision.changes.map((change) => revisionFieldLabel(change.field, card.kind, 'fa')),
    ...(revision.images_added.length === 0 ? [] : [IMAGE_LINE_LABELS.added.fa]),
    ...(revision.images_removed.length === 0 ? [] : [IMAGE_LINE_LABELS.removed.fa]),
  ]
}

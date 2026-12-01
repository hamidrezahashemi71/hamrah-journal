import { isUntouchedDraft } from '../../../shared/card-kinds/draft.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import type { CardRevision } from '../../../shared/schemas/card-revision.ts'

/**
 * **What a card's `### HH:MM #hashtag` heading carries after its hashtag** — ★ when he starred it, "(tacked)" when he tacked it to
 * the top of its day (DAY-PIN-1, D-1118), then his tags as `[tag]` in his order (FIELD-1D, D-597); "(draft)" on a #live he has not touched (P5). Each with its space before it,
 * or nothing. Moved out of `markdown.ts` whole when SMB7-B's context line would have grown it past its ceiling.
 */
export function headingMarks(card: Card, tags: readonly string[], revisions: readonly CardRevision[]): string {
  const draft = isUntouchedDraft(card.kind, revisions.filter((revision) => revision.seq > 0).length)
  return [...(card.starred === 1 ? ['★'] : []), ...(card.day_tack === null ? [] : ['(tacked)']), ...tags.map((label) => `[${label}]`), ...(draft ? ['(draft)'] : [])].map((mark) => ` ${mark}`).join('')
}

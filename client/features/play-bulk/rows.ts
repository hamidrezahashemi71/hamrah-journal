import type { BulkUnchanged, PlayBulkPreview, UndoRefusal } from '../../../shared/schemas/play-bulk.ts'
import { BULK_REFS_MAX } from '../../../shared/schemas/play-bulk.ts'
import { PLAY_TAG_MAX } from '../../../shared/schemas/play-tag.ts'

/**
 * **What the dialog says and allows, from what it holds** (SETUP-BULK-1, D-1190) — pure. The server's preview already names and
 * sorts every card; this decides which answer belongs to what stands in the field now, whether the press may be made, and the
 * one line beside it.
 */

/** What the dialog asks: the codes read from his text, and the play he pressed. */
export interface BulkAsked {
  readonly refs: readonly string[]
  readonly target: string | null
}

/** The question an answer belongs to — a preview is drawn and confirmed only for the question it was asked. */
export const askedKey = ({ refs, target }: BulkAsked): string => JSON.stringify([refs, target])

/** More codes than one change may hold: the server would refuse the question itself, so it is not asked. */
export const tooManyCodes = ({ refs }: BulkAsked): boolean => refs.length > BULK_REFS_MAX

export type FootMessage =
  | { readonly say: 'sim' | 'retired' | 'pick' | 'stale' }
  | { readonly say: 'too-many'; readonly max: number }

/** The line beside the press: what keeps it shut, or what happened since — one at a time, the first that holds. */
export function footMessage(asked: BulkAsked, preview: PlayBulkPreview | null, stale: boolean): FootMessage | null {
  if (tooManyCodes(asked)) return { say: 'too-many', max: BULK_REFS_MAX }
  if (preview?.blocked === 'SIM') return { say: 'sim' }
  if (preview?.blocked === 'RETIRED') return { say: 'retired' }
  if (preview?.blocked === 'TOO_MANY') return { say: 'too-many', max: PLAY_TAG_MAX }
  if (stale) return { say: 'stale' }
  return asked.refs.length > 0 && asked.target === null ? { say: 'pick' } : null
}

/** Cards that stay, split as they are drawn: the codes of no card on one line, every other on its own with its reason. */
export function staying(unchanged: readonly BulkUnchanged[]): { readonly missing: readonly string[]; readonly rows: readonly BulkUnchanged[] } {
  const isMissing = (one: BulkUnchanged): boolean => one.reason.code === 'NOT_FOUND'
  return { missing: unchanged.filter(isMissing).map((one) => one.ref), rows: unchanged.filter((one) => !isMissing(one)) }
}

/** Why the last change cannot be taken back, each reason with its cards, in the order the page says them; none when it can. */
export function undoHeldBy(refused: readonly UndoRefusal[]): readonly { readonly why: UndoRefusal['why']; readonly refs: readonly string[] }[] {
  return (['CHANGED', 'BINNED', 'CHECKLIST'] as const)
    .map((why) => ({ why, refs: refused.filter((one) => one.why === why).map((one) => one.ref) }))
    .filter((one) => one.refs.length > 0)
}

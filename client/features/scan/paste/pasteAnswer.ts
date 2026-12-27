import type { OutsideTerms } from '../../../../shared/plan-outside/terms.ts'
import { readPlanBlock } from '../../../../shared/scan/plan-block.ts'
import { seedOfBlock, type BlockFacts } from '../../../../shared/scan/plan-block-seed.ts'
import type { BlockRefusal } from '../../../../shared/scan/plan-block-refusal.ts'
import type { CardSeed } from '../../cards/index.ts'

/**
 * **What one Ctrl+V on a day page comes to** (SCAN-2, D-1267; the plan's §3.1) — pure. In this order: no block on the clipboard;
 * a block, on another day's page; no new plan while the day is paused; a block that does not read, or that the journal's facts
 * refuse; the block whole, as the main plan form's opening values. Nothing is saved, and no plan is made here.
 */
export type PasteAnswer =
  | { readonly say: 'NONE' | 'NOT_TODAY' | 'NOT_READY' }
  | { readonly say: 'PAUSED'; readonly line: string }
  | { readonly say: 'REFUSED'; readonly refusal: BlockRefusal }
  | { readonly say: 'OPEN'; readonly seed: CardSeed }

export function pasteAnswer(text: string, { isToday, paused, ready, facts }: {
  readonly isToday: boolean
  /** Why no new plan is made now; null when one may be. */
  readonly paused: string | null
  /** The page has what a plan form needs: its symbols and its balance. */
  readonly ready: boolean
  readonly facts: BlockFacts
}): PasteAnswer {
  const read = readPlanBlock(text)
  if (read.read === 'NONE') return { say: 'NONE' }
  if (!isToday) return { say: 'NOT_TODAY' }
  if (paused !== null) return { say: 'PAUSED', line: paused }
  if (read.read === 'REFUSED') return { say: 'REFUSED', refusal: read.refusal }
  if (!ready) return { say: 'NOT_READY' }
  const judged = seedOfBlock(read.block, facts)
  if (!judged.ok) return { say: 'REFUSED', refusal: judged.refusal }
  return { say: 'OPEN', seed: { ...judged.seed, outside: judged.outside, outsideTerms: termsOf(judged, facts) } }
}

/** What the form is told of the block and never sends — a file's as a paste's. */
export const termsOf = ({ lots, expiryDay }: Pick<OutsideTerms, 'lots' | 'expiryDay'>, { brokerNow, seenAt }: BlockFacts): OutsideTerms =>
  ({ lots, expiryDay, brokerOffsetSeconds: brokerNow === null ? null : brokerNow - Math.floor(Date.parse(seenAt) / 1000) })

/** Just enough of the page to say whose a paste is. */
export interface PastePage {
  readonly hasOpen: (selector: string) => boolean
  readonly typing: boolean
  readonly ownKeys: boolean
}

/** **Whether a paste is the page's at all** — the keyboard map's own rules (`useCardKeymap`): no dialog, list or menu open, no text field, no part with keys of its own. And text alone: a paste that carries a file is a picture's. */
export const isPagePaste = (page: PastePage, clipboard: { readonly text: string; readonly files: number }): boolean =>
  clipboard.files === 0 && clipboard.text !== '' && !page.typing && !page.ownKeys && !page.hasOpen('dialog[open]') && !page.hasOpen('[role="listbox"], [role="menu"]')

import type { BlockId } from './registry.ts'

/**
 * **A category's one «ذخیره», as data** (UX-6B, D-819). Each block that saves through it says whether it holds an edit
 * and whether that edit can be sent; the button is live only when something is dirty and nothing dirty is invalid. A
 * press writes the dirty blocks in the pane's order, each through its own existing route — so a category's save writes
 * that category's fields and nothing else — and stops at the first that does not go through: what was written before it
 * is clean, it and everything after it keep what he typed (UX rule 4).
 */
export type BlockOutcome =
  | { readonly state: 'saved' }
  /** The route refused or failed — `reason` is the server's sentence, or the block's own fallback. */
  | { readonly state: 'failed'; readonly reason: string }
  /** Its own boxes refused on the press: the marked fields say why. */
  | { readonly state: 'refused' }
  /** He was asked (the opening-balance warning) and went back: nothing is said. */
  | { readonly state: 'cancelled' }

export interface BlockStatus {
  readonly dirty: boolean
  readonly valid: boolean
}

export type CategoryOutcome =
  | { readonly state: 'saved'; readonly saved: readonly BlockId[] }
  | { readonly state: 'failed' | 'refused' | 'cancelled'; readonly saved: readonly BlockId[]; readonly at: BlockId; readonly reason: string | null }
  | { readonly state: 'nothing' }

export function canSave(statuses: readonly BlockStatus[]): boolean {
  const dirty = statuses.filter((status) => status.dirty)
  return dirty.length > 0 && dirty.every((status) => status.valid)
}

export interface SaveStep {
  readonly id: BlockId
  readonly dirty: boolean
  readonly save: () => Promise<BlockOutcome>
}

export async function saveInOrder(steps: readonly SaveStep[]): Promise<CategoryOutcome> {
  const dirty = steps.filter((step) => step.dirty)
  if (dirty.length === 0) return { state: 'nothing' }
  const saved: BlockId[] = []
  for (const step of dirty) {
    let outcome: BlockOutcome
    try {
      outcome = await step.save()
    } catch (cause: unknown) {
      outcome = { state: 'failed', reason: cause instanceof Error ? cause.message : String(cause) }
    }
    if (outcome.state !== 'saved') return { state: outcome.state, saved, at: step.id, reason: outcome.state === 'failed' ? outcome.reason : null }
    saved.push(step.id)
  }
  return { state: 'saved', saved }
}

/**
 * **Whether leaving asks first** (D-819): a move to another address while the category holds an edit — another
 * category, another account, another page, the back button. The same address is no move; a leave he has just
 * confirmed is not asked twice.
 */
export function leaveAsks({ dirty, from, to, confirmed }: { dirty: boolean; from: string; to: string; confirmed: string | null }): boolean {
  return dirty && to !== from && to !== confirmed
}

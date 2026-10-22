import { isClosable } from './card-kinds/link.ts'
import type { CardKindId } from './card-kinds/types.ts'

/**
 * **When a plan may be marked «از دست رفت», and when the mark may be taken back** (GREEN-3 B, D-685). Pure (rule 8):
 * the repository reads the facts and asks; the route turns a sentence into a 400.
 *
 * A missed setup is one he saw and did not take. So only an **open** plan can be missed: one a trade was recorded from
 * was taken, one closed was withdrawn or ended at the broker, and one whose alternative was taken was decided. The
 * mark is undoable (owner's ruling 2026-10-22): a misclick is not permanent, and the verdict goes with it.
 */
export interface MissedFacts {
  readonly kind: CardKindId
  readonly deleted_at: string | null
  readonly missed_at: string | null
  readonly closed: boolean
  readonly recorded: boolean
  readonly not_taken: boolean
}

export function missedRefusal(facts: MissedFacts): string | null {
  if (!isClosable(facts.kind)) return 'only a plan can be marked missed'
  if (facts.deleted_at !== null) return 'this plan is deleted'
  if (facts.missed_at !== null) return 'this plan is already marked missed'
  if (facts.recorded) return 'a trade is already recorded from this plan'
  if (facts.closed) return 'this plan is closed'
  if (facts.not_taken) return 'the other alternative of this plan was taken'
  return null
}

/** Only a missed plan can be put back — to open, with its verdict gone. */
export function unmissRefusal(facts: Pick<MissedFacts, 'kind' | 'deleted_at' | 'missed_at'>): string | null {
  if (!isClosable(facts.kind)) return 'only a plan can be marked missed'
  if (facts.deleted_at !== null) return 'this plan is deleted'
  if (facts.missed_at === null) return 'this plan is not marked missed'
  return null
}

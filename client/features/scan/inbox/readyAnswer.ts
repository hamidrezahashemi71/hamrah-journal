import type { InboxReady } from '../../../../shared/scan/inbox.ts'
import type { BlockRefusal } from '../../../../shared/scan/plan-block-refusal.ts'
import { seedOfBlock, type BlockFacts } from '../../../../shared/scan/plan-block-seed.ts'
import { readPlanBlock } from '../../../../shared/scan/plan-block.ts'
import type { CardSeed } from '../../cards/index.ts'
import { termsOf } from '../paste/pasteAnswer.ts'

export type ReadyAnswer = { readonly ok: true; readonly seed: CardSeed } | { readonly ok: false; readonly refusal: BlockRefusal }

/**
 * **A ready file as a plan's opening values** (SCAN-2, D-1271) — the paste's one reader and judge, with the file's name and **the age
 * of its first read, which is its row's**, not this page's. Null: the file holds no block any more; the next read drops its row.
 */
export function readyAnswer(file: InboxReady, facts: BlockFacts): ReadyAnswer | null {
  const read = readPlanBlock(file.text)
  if (read.read === 'NONE') return null
  if (read.read === 'REFUSED') return { ok: false, refusal: read.refusal }
  const judged = seedOfBlock(read.block, facts)
  if (!judged.ok) return { ok: false, refusal: judged.refusal }
  return {
    ok: true,
    seed: {
      ...judged.seed, outsideTerms: termsOf(judged, facts),
      outside: { ...judged.outside, source: 'PLAN_FILE', format_version: 2, inbox_file: file.file_name, age_seconds: file.age_seconds, seen_at: file.seen_at },
    },
  }
}

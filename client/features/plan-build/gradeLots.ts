import type { Grade } from '../../../shared/schemas/grade.ts'
import type { SizedPlan } from './buildSeed.ts'

/** What the panel was asked: the plan's position, its grade, and the lots the answer would take the place of. */
export type Asked = SizedPlan & { readonly lots: number | null }

/** The form as it stands, in the question's own words; null while it has no symbol or no direction. */
export function askedNow({ position, grade }: {
  readonly position: {
    readonly symbol: string | null
    readonly direction: 'LONG' | 'SHORT' | null
    readonly draft: { readonly entryScaled: number | null; readonly stopScaled: number | null; readonly targetScaled: number | null; readonly volumeLotsHundredths: number | null }
  }
  readonly grade: Grade | null
}): Asked | null {
  const { symbol, direction, draft } = position
  if (symbol === null || direction === null) return null
  return { symbol, direction, entryScaled: draft.entryScaled, stopScaled: draft.stopScaled, targetScaled: draft.targetScaled, lots: draft.volumeLotsHundredths, grade }
}

/**
 * **The panel's answer counts only for the form it was asked of** (`data-integrity-reviewer`, 2026-12-27). The read takes a
 * moment and the boxes stay open: a price, a size, a symbol or another grade that came meanwhile makes the answer one for a plan
 * no longer on screen, and it is dropped — written, it would save prices the boxes do not show. Null: dropped.
 */
export async function answerFor<T>(asked: Asked, read: Promise<T>, now: () => Asked | null): Promise<T | null> {
  const answer = await read
  const stands = now()
  return stands !== null && (Object.keys(asked) as (keyof Asked)[]).every((key) => stands[key] === asked[key]) ? answer : null
}

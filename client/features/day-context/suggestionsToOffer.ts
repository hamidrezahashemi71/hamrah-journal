import type { ContextSuggestions } from './api.ts'

/** The two boxes a suggestion may fill. */
export type SuggestionBox = 'ctxRange' | 'ctxAgainst'

/** Which suggestions are offered: only a bucket at the gate with a weight to give, never "with" (it is the yardstick). Pure. */
export function suggestionsToOffer(suggestions: ContextSuggestions | null): { box: SuggestionBox; bucket: 'RANGE' | 'AGAINST'; bp: number; n: number }[] {
  if (suggestions === null) return []
  return (['RANGE', 'AGAINST'] as const).flatMap((bucket) => {
    const one = suggestions[bucket]
    return one.offered && one.suggested_bp !== null ? [{ box: bucket === 'RANGE' ? 'ctxRange' as const : 'ctxAgainst' as const, bucket, bp: one.suggested_bp, n: one.n_bucket }] : []
  })
}

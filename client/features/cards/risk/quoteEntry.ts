import { resized, type RiskContext, type RiskDraft } from './recompute.ts'

/**
 * **An entry taken from MetaTrader's quote moves the entry and nothing else** (WRAP-1 item 1, owner 2026-10-14): the
 * Bid/Ask press is "fill at the market", not "move the whole plan". The stop and target stay where he put them, and the
 * volume re-sizes from the new distance at the recorded risk. With no stop yet it seeds nothing (D-540). **A quote at
 * or beyond his stop sizes nothing**: the market is already past the stop, and the distance left (cents) would size
 * many lots — `sizeForRisk` measures the distance either way round. A typed entry is `applyEdit`'s row 1, unchanged.
 */
export function placeEntryKeepingStop(draft: RiskDraft, entryScaled: number | null, context: RiskContext): RiskDraft {
  const placed: RiskDraft = { ...draft, entryScaled }
  const stop = draft.stopScaled
  if (stop === null) return placed
  const beyond = entryScaled !== null && (draft.direction === 'LONG' ? entryScaled <= stop : entryScaled >= stop)
  // With no percent asked the lots are his own, sized from nothing: they stay (D-1255).
  return beyond && draft.riskPctBp !== null ? { ...placed, volumeLotsHundredths: null } : resized(placed, context)
}

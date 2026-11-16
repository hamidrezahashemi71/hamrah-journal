import { sideOfDeal, type Deal } from '../schemas/deal.ts'
import type { LivePosition } from '../schemas/live.ts'
import { positionSubject } from './facts.ts'

/**
 * **Whether one read of the deals answers for one snapshot's open positions** (HOTFIX-BASIS-1, D-1007). Pure.
 *
 * The guard judges a balance and a deals read together; the balance check (`deals-cache.ts`) proves they were read at
 * the same balance, and this proves they hold the same trades. For every position the read OPENS — an `IN` deal inside
 * it — the volume still open by its deals (IN − OUT/OUT_BY, hundredths of a lot) must be the volume the snapshot holds,
 * and 0 when the snapshot does not hold it. Two races fail it, the same two that make a day's start out of a residue:
 *
 *   (a) MetaTrader's balance holds a close its history does not yet — the read still opens the position (2026-11-16)
 *   (b) a close lands between the connector's balance read and its deals read — the deals close a position the
 *       snapshot, read before both, still holds
 *
 * **Judged only where the read can know** (scope-warden, D-1007): a position whose `IN` is not in the read — opened
 * before its window — is not judged, so its `OUT` is never netted below 0; and a position with any `INOUT` (a netting
 * account's reversal, never a hedging one's) is not judged at all, so a reversal can never be a false disagreement.
 */
export function readAgrees(positions: readonly LivePosition[], deals: readonly Deal[]): boolean {
  const held = new Map(positions.map((position) => [position.ticket, position.volume_lots_hundredths]))
  const open = new Map<number, number>()
  const reversed = new Set<number>()
  for (const deal of deals) {
    if (deal.entry === 'INOUT') reversed.add(deal.position_id)
    if (deal.entry === 'IN') open.set(deal.position_id, (open.get(deal.position_id) ?? 0) + deal.volume_lots_hundredths)
  }
  for (const deal of deals) {
    if (sideOfDeal(deal.entry) !== 'closing' || !open.has(deal.position_id)) continue
    open.set(deal.position_id, (open.get(deal.position_id) ?? 0) - deal.volume_lots_hundredths)
  }
  return [...open].every(([id, volume]) => reversed.has(id) || volume === (held.get(positionSubject(id)) ?? 0))
}

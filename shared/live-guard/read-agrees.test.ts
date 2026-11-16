import { describe, expect, it } from 'vitest'

import type { Deal } from '../schemas/deal.ts'
import { readAgrees } from './read-agrees.ts'
import { deal, position } from './test-facts.ts'

/**
 * **Whether a deals read holds the snapshot's trades** (HOTFIX-BASIS-1, D-1007). A position is named by its id on both
 * sides (`POSITION:<id>` in the snapshot), and volumes are hundredths of a lot.
 *
 * Red-proofs, each against this file alone: netting an `OUT` whose `IN` is not in the read — the older position reads
 * as a disagreement; judging a position with an `INOUT` — the reversal reads as one; comparing only whether a position
 * is held, not its volume — the partial close in flight agrees.
 */
const ID = 395_100_001
const OTHER = 395_100_002
const legOf = (id: number, entry: Deal['entry'], volume = 10): Deal => deal({ position_id: id, entry, volume_lots_hundredths: volume })
const holding = (id: number, volume: number) => position({ ticket: `POSITION:${String(id)}`, volume_lots_hundredths: volume })

describe('a read that holds the snapshot’s trades', () => {
  it('agrees: an open position, a closed one, and nothing at all', () => {
    expect(readAgrees([holding(ID, 10)], [legOf(ID, 'IN')])).toBe(true)
    expect(readAgrees([], [legOf(ID, 'IN'), legOf(ID, 'OUT')])).toBe(true)
    expect(readAgrees([], [])).toBe(true)
  })

  it('agrees on a partial close — the volume still open is the volume held', () => {
    expect(readAgrees([holding(ID, 6)], [legOf(ID, 'IN', 10), legOf(ID, 'OUT', 4)])).toBe(true)
  })

  it('agrees on two hedged positions on one symbol, each by its own id', () => {
    expect(readAgrees([holding(OTHER, 10)], [legOf(ID, 'IN'), legOf(OTHER, 'IN'), legOf(ID, 'OUT')])).toBe(true)
  })

  it('agrees on a close-by: each position closed by its own OUT_BY', () => {
    expect(readAgrees([], [legOf(ID, 'IN'), legOf(OTHER, 'IN'), legOf(ID, 'OUT_BY'), legOf(OTHER, 'OUT_BY')])).toBe(true)
  })
})

describe('a read that does not', () => {
  it('(a) opens a position the snapshot no longer holds — its close not in the history yet (2026-11-16)', () => {
    expect(readAgrees([], [legOf(ID, 'IN')])).toBe(false)
  })

  it('(b) closes a position the snapshot still holds — the close between the balance read and the deals read', () => {
    expect(readAgrees([holding(ID, 10)], [legOf(ID, 'IN'), legOf(ID, 'OUT')])).toBe(false)
  })

  it('holds a partial close the snapshot has not seen', () => {
    expect(readAgrees([holding(ID, 10)], [legOf(ID, 'IN', 10), legOf(ID, 'OUT', 4)])).toBe(false)
  })
})

describe('what it does not judge', () => {
  it('a position opened before the read — its OUT is never netted below 0, and a snapshot position with no IN is left alone', () => {
    expect(readAgrees([], [legOf(ID, 'OUT')])).toBe(true)
    expect(readAgrees([holding(ID, 10)], [])).toBe(true)
  })

  it('a position with a reversal (INOUT, a netting account) — not judged at all', () => {
    expect(readAgrees([holding(ID, 5)], [legOf(ID, 'IN', 10), legOf(ID, 'INOUT', 15)])).toBe(true)
  })
})

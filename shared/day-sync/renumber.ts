import type { PyramidLeg } from '../pyramids.ts'
import type { Card } from '../schemas/card.ts'
import type { SyncRow } from './proposal.ts'

/**
 * **A pyramid's legs once he has said which rows are not adds** (5L-B, D-422). Pure, and read twice: by the apply,
 * which writes the two columns, and by the preview, which says the leg beside each row's tick — so the number he
 * confirms is the number written.
 *
 * A row he refuses becomes the first leg of a pyramid named after its own deal (5L-B2). Every other row of the pyramid
 * it was proposed into moves down by the refused legs below it: of 1, 2, 3 with the second refused, the third is leg 2.
 *
 * **A two-target plan's two trades are one leg** (D-1241): refused together they are one leg taken out, and one pyramid of their own.
 *
 * `refused` holds only rows that are being **written**: a refused row that is skipped writes no card, so its deal is
 * still the leg the deals say it is for the sync that does write it, and nothing moves around it.
 *
 * A row with no pyramid in its columns — the read did not hold its first leg — is not in the answer.
 */
export interface LegOfRow {
  readonly pyramid_id: string
  readonly leg_index: number
}

export function legsAfter(rows: readonly SyncRow[], refused: readonly string[]): ReadonlyMap<string, LegOfRow> {
  const legs = rows.flatMap((row) => {
    const { pyramid_id, leg_index } = row.columns
    return typeof pyramid_id === 'string' && typeof leg_index === 'number' ? [{ ticket: row.ticket, pyramid_id, leg_index, out: row.add !== null && refused.includes(row.ticket), held: row.add?.other_half_written === true }] : []
  })
  return new Map(legs.map((leg) => {
    const one = legs.filter((other) => other.pyramid_id === leg.pyramid_id)
    if (leg.out) return [leg.ticket, { pyramid_id: one.find((other) => other.out && other.leg_index === leg.leg_index)?.ticket ?? leg.ticket, leg_index: 1 }]
    // Leg numbers, each once, and only those no written row still is.
    const stays = new Set(one.filter((other) => !other.out).map((other) => other.leg_index))
    const below = new Set(one.filter((other) => other.out && other.leg_index < leg.leg_index && !other.held && !stays.has(other.leg_index)).map((other) => other.leg_index)).size
    return [leg.ticket, { pyramid_id: leg.pyramid_id, leg_index: leg.leg_index - below }]
  }))
}

/** Whether a two-target plan's other half is already a card at this leg (D-1241): refusing this half then frees no number. */
export function otherHalfWritten(leg: PyramidLeg & { readonly state: 'leg' }, positionId: number, legs: ReadonlyMap<number, PyramidLeg>, ticketed: readonly Pick<Card, 'pyramid_id' | 'leg_index'>[]): { readonly other_half_written?: true } {
  const paired = leg.half_of !== undefined || [...legs.values()].some((one) => one.state === 'leg' && one.half_of === positionId)
  return paired && ticketed.some((card) => card.pyramid_id === leg.pyramid_id && card.leg_index === leg.leg_index) ? { other_half_written: true } : {}
}

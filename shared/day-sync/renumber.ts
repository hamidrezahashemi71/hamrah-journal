import type { SyncRow } from './proposal.ts'

/**
 * **A pyramid's legs once he has said which rows are not adds** (5L-B, D-422). Pure, and read twice: by the apply,
 * which writes the two columns, and by the preview, which says the leg beside each row's tick — so the number he
 * confirms is the number written.
 *
 * A row he refuses becomes the first leg of a pyramid named after its own deal (5L-B2). Every other row of the pyramid
 * it was proposed into moves down by the refused legs below it: of 1, 2, 3 with the second refused, the third is leg 2.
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
    return typeof pyramid_id === 'string' && typeof leg_index === 'number' ? [{ ticket: row.ticket, pyramid_id, leg_index, out: row.add !== null && refused.includes(row.ticket) }] : []
  })
  return new Map(legs.map((leg) => {
    if (leg.out) return [leg.ticket, { pyramid_id: leg.ticket, leg_index: 1 }]
    const below = legs.filter((other) => other.out && other.pyramid_id === leg.pyramid_id && other.leg_index < leg.leg_index).length
    return [leg.ticket, { pyramid_id: leg.pyramid_id, leg_index: leg.leg_index - below }]
  }))
}

import type { SyncChoice, SyncRow } from '../../../shared/day-sync/proposal.ts'

/**
 * **What he has chosen for each row of one preview** (day 23B-1) — pure, so the rules are tested without a screen.
 *
 * A row starts at the preview's own default (`write`, or `skip` beside a twin or a card he deleted — never
 * `link`, R-a). The one rule that crosses rows: **a trade recorded from a plan row of this sync travels with it**.
 * Choosing the trade (written or linked) brings its plan row with it; skipping the plan row skips its trades.
 * Written alone, the trade would land unlinked for good — the server refuses that pair too (D-322).
 */
export type Picks = ReadonlyMap<string, SyncChoice>

export function defaultPicks(rows: readonly SyncRow[]): Picks {
  return new Map(rows.map((row) => [row.ticket, row.choice]))
}

const planRowOf = (row: SyncRow): string | null =>
  row.plan !== null && 'row_ticket' in row.plan ? row.plan.row_ticket : null

export function choose(rows: readonly SyncRow[], picks: Picks, ticket: string, choice: SyncChoice): Picks {
  const next = new Map(picks)
  next.set(ticket, choice)
  if (choice === 'skip') {
    for (const row of rows) if (planRowOf(row) === ticket) next.set(row.ticket, 'skip')
    return next
  }
  const row = rows.find((one) => one.ticket === ticket)
  const planTicket = row === undefined ? null : planRowOf(row)
  const plan = rows.find((one) => one.ticket === planTicket)
  /** A plan row beside a plan he typed is linked to it rather than written beside it. */
  if (plan !== undefined && next.get(plan.ticket) === 'skip') next.set(plan.ticket, plan.twin === null ? 'write' : 'link')
  return next
}

/**
 * The confirm's request: the rows to write, the rows to link, and the rows recorded from the `#plan` he typed beside
 * them (D-326) — that last only for a row still being written or linked, so skipping a row takes its plan with it.
 */
export function picked(
  rows: readonly SyncRow[],
  picks: Picks,
  withPlan: ReadonlySet<string> = new Set(),
): { ticked: string[]; linked: string[]; with_plan: string[] } {
  const of = (choice: SyncChoice) => rows.filter((row) => picks.get(row.ticket) === choice).map((row) => row.ticket)
  const with_plan = rows
    .filter((row) => row.plan_twin !== null && withPlan.has(row.ticket) && (picks.get(row.ticket) ?? 'skip') !== 'skip')
    .map((row) => row.ticket)
  return { ticked: of('write'), linked: of('link'), with_plan }
}

import { dependsOn, type SyncChoice, type SyncRow } from '../../../shared/day-sync/proposal.ts'

/**
 * **What he has chosen for each row of one preview** (day 23B-1) — pure, so the rules are tested without a screen.
 *
 * A row starts at the preview's own default (`write`, or `skip` beside a twin or a card he deleted — never
 * `link`, R-a). The one rule that crosses rows: **a row travels with the rows of this sync it is linked to** — a
 * trade with its plan row, and since 23B-1d a result with the trade row it settles (`dependsOn`). Choosing a row
 * (written or linked) brings what it depends on; skipping a row skips what depends on it. Written alone, it would
 * land unlinked for good — the server refuses that too (D-322).
 */
export type Picks = ReadonlyMap<string, SyncChoice>

export function defaultPicks(rows: readonly SyncRow[]): Picks {
  return new Map(rows.map((row) => [row.ticket, row.choice]))
}

export function choose(rows: readonly SyncRow[], picks: Picks, ticket: string, choice: SyncChoice): Picks {
  const next = new Map(picks)
  next.set(ticket, choice)
  if (choice === 'skip') skipDependents(rows, next, ticket)
  else {
    bringDependencies(rows, next, ticket)
    restoreDependents(rows, next, ticket)
  }
  return next
}

/**
 * Choosing a row back brings back what skipped only because of it: a dependent with nothing of its own to hold it on
 * skip — no twin, no deleted card. Without this, linking a trade row he typed would leave its result unticked, and
 * its money silently out of the confirm. A dependent with its own reason stays where it is: that is his to choose.
 */
function restoreDependents(rows: readonly SyncRow[], picks: Map<string, SyncChoice>, ticket: string): void {
  for (const row of rows) {
    if (dependsOn(row).includes(ticket) && picks.get(row.ticket) === 'skip' && row.twin === null && row.deleted === null) {
      picks.set(row.ticket, 'write')
      restoreDependents(rows, picks, row.ticket)
    }
  }
}

/** Skipping a row skips every row that depends on it — a plan's trades, and in turn their results. */
function skipDependents(rows: readonly SyncRow[], picks: Map<string, SyncChoice>, ticket: string): void {
  for (const row of rows) {
    if (dependsOn(row).includes(ticket) && picks.get(row.ticket) !== 'skip') {
      picks.set(row.ticket, 'skip')
      skipDependents(rows, picks, row.ticket)
    }
  }
}

/**
 * Choosing a row brings every row it depends on that is still skipped — a result its trade row, a trade its plan row.
 * A row beside a card he typed is linked to it rather than written beside it, when it has a link to offer.
 */
function bringDependencies(rows: readonly SyncRow[], picks: Map<string, SyncChoice>, ticket: string): void {
  const row = rows.find((one) => one.ticket === ticket)
  for (const needed of row === undefined ? [] : dependsOn(row)) {
    const target = rows.find((one) => one.ticket === needed)
    if (target === undefined || picks.get(target.ticket) !== 'skip') continue
    picks.set(target.ticket, target.twin !== null && target.link !== null ? 'link' : 'write')
    bringDependencies(rows, picks, target.ticket)
  }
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

/**
 * **The add rows he said are not adds** (5L-B2) — and only of a card being WRITTEN: a linked card takes no pyramid from
 * the sync, and a skipped row writes no card, so "not an add" said of either would be a choice with nothing to land on.
 */
export function notAddsOf(rows: readonly SyncRow[], picks: Picks, notAdds: ReadonlySet<string>): string[] {
  return rows.filter((row) => row.add !== null && notAdds.has(row.ticket) && picks.get(row.ticket) === 'write').map((row) => row.ticket)
}

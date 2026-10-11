import { dependsOn, type ClosureRow, type SyncRow } from '../../shared/day-sync/proposal.ts'

/**
 * **What a confirm may not ask for** — each as a sentence, or null (23A-2 onward; beside `sync-plan.ts` since 5L-B).
 * Pure. The client cannot send rows, only tickets, and these are the ticket sets that mean nothing or would write
 * something he could not have seen.
 */

/** A ticket of a group the preview did not offer means nothing: the client sends tickets, never evidence. */
export function offeredRefusal(what: string, offered: readonly { readonly ticket: string }[], sent: readonly string[]): string | null {
  const unknown = sent.filter((ticket) => !offered.some((row) => row.ticket === ticket))
  return unknown.length > 0 ? `not a ${what} of this preview: ${unknown.join(', ')}` : null
}

/** A closure ticket the preview did not offer means nothing: the client sends tickets, never evidence. */
export function closedRefusal(closures: readonly ClosureRow[], closed: readonly string[]): string | null {
  const unknown = closed.filter((ticket) => !closures.some((row) => row.ticket === ticket))
  return unknown.length > 0 ? `not a closure of this preview: ${unknown.join(', ')}` : null
}

/**
 * - a ticket not in the preview;
 * - one row both written and linked — a new card AND his own filled would be the double record a twin exists
 *   to prevent;
 * - a link on a row with no twin, or with no link to offer (a `#result`'s twin only unticks it, D-310), or two rows
 *   linked to one card he typed (only the first could take a ticket);
 * - a row that depends on another row of this sync, chosen without it — a trade recorded from a plan row
 *   (`data-integrity-reviewer`, 23A-2), or a result settling a trade row (23B-1d), on its own day or another
 *   (23B-2): written alone it would land unlinked for good (both columns are write-once), and the next sync calls it
 *   already synced.
 */
export function choiceRefusal(rows: readonly SyncRow[], ticked: readonly string[], linked: readonly string[]): string | null {
  const unknown = [...ticked, ...linked].filter((ticket) => !rows.some((row) => row.ticket === ticket))
  if (unknown.length > 0) return `not a row of this preview: ${unknown.join(', ')}`
  const both = ticked.filter((ticket) => linked.includes(ticket))
  if (both.length > 0) return `written and linked at once — choose one: ${both.join(', ')}`
  const linkedRows = rows.filter((row) => linked.includes(row.ticket))
  const twinless = linkedRows.filter((row) => row.twin === null || row.link === null).map((row) => row.ticket)
  if (twinless.length > 0) return `no card of yours to link to: ${twinless.join(', ')}`
  const twins = linkedRows.map((row) => row.twin?.card_id)
  const shared = linkedRows.filter((row, index) => twins.indexOf(row.twin?.card_id) !== index).map((row) => row.ticket)
  if (shared.length > 0) return `one card of yours linked to two rows: ${shared.join(', ')}`

  const chosen = new Set([...ticked, ...linked])
  const orphaned = rows.flatMap((row) =>
    dependsOn(row).filter((ticket) => chosen.has(row.ticket) && !chosen.has(ticket)).map((ticket) => `${row.ticket} (${ticket})`),
  )
  return orphaned.length > 0 ? `linked to a row left unticked — tick both or neither: ${orphaned.join(', ')}` : null
}

/**
 * **A typed plan chosen as a row's plan** (D-326) must be one the preview offered, on a row he is writing or
 * linking — a plan link on a skipped row would be a choice with nothing to land on — and one typed plan is the
 * plan of one row: the preview offered it to each look-alike deal, and only he can say which one it was.
 */
export function planTwinRefusal(
  rows: readonly SyncRow[],
  choices: { readonly ticked: readonly string[]; readonly linked: readonly string[]; readonly with_plan: readonly string[] },
): string | null {
  const asked = rows.filter((row) => choices.with_plan.includes(row.ticket))
  const offered = asked.length === choices.with_plan.length && asked.every((row) => row.plan_twin !== null)
  if (!offered) return `no plan of yours was offered for: ${choices.with_plan.join(', ')}`
  const skipped = asked.filter((row) => !choices.ticked.includes(row.ticket) && !choices.linked.includes(row.ticket))
  if (skipped.length > 0) return `a plan chosen for a row that is not written or linked: ${skipped.map((row) => row.ticket).join(', ')}`
  const plans = asked.map((row) => row.plan_twin?.card_id)
  const twice = asked.filter((row, index) => plans.indexOf(row.plan_twin?.card_id) !== index)
  return twice.length > 0 ? `one plan of yours chosen for two rows: ${twice.map((row) => row.ticket).join(', ')}` : null
}

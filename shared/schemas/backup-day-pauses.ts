import { inForceAt, pausesOverlap } from '../day-pause/rule.ts'
import type { DayEnd } from './day-end.ts'
import type { DayPause } from './day-pause.ts'

/** One problem, as `ctx.addIssue` takes it — `backup-guard.ts`'s shape. */
interface Issue {
  readonly path: (string | number)[]
  readonly message: string
}

/**
 * **His pauses, judged before a restore touches anything** (0088, PAUSE-1, D-1119) — what the table would refuse mid-restore,
 * after the image files were copied, refused here with a sentence instead: an id once; each of an account the file holds;
 * two of one account that meet by their EFFECTIVE ends (`day_pauses_never_overlap`'s own rule, `pausesOverlap`); and a pause
 * not cut short that is still in force at the instant a stop of its account was written — the stop ends the pause in force
 * in its own transaction, so a journal never holds one. Never what a valid journal holds (data-integrity-reviewer,
 * 2026-12-02): "in force at the stop", not the plan's "ends after it" — a clock stepped back can leave a valid pause that
 * begins after a stop; and a pause his play had already cut short at a later instant is left as it was by a stop on a clock
 * stepped back, so it is not refused either.
 */
export function pauseIssues(pauses: readonly DayPause[], ends: readonly DayEnd[], accountIds: ReadonlySet<string>): Issue[] {
  const issues: Issue[] = []
  const ids = new Set<string>()
  pauses.forEach((pause, index) => {
    if (ids.has(pause.id)) issues.push({ path: ['day_pauses', index, 'id'], message: `day_pauses contains ${pause.id} twice — this backup is damaged` })
    ids.add(pause.id)
    if (!accountIds.has(pause.account_id)) {
      issues.push({ path: ['day_pauses', index, 'account_id'], message: `a pause of ${pause.broker_day} belongs to account ${pause.account_id}, which is not in this backup` })
    }
    const stop = pause.ended_at === null ? ends.find((end) => end.account_id === pause.account_id && inForceAt(pause, Date.parse(end.ended_at))) : undefined
    if (stop !== undefined) issues.push({ path: ['day_pauses', index, 'ended_at'], message: `a pause of ${pause.broker_day} is still in force when ${stop.broker_day} was ended — this backup is damaged` })
  })
  return [...issues, ...overlapIssues(pauses)]
}

/**
 * Two pauses of one account that meet — in the order they began, each against the earlier ones not yet over at its start.
 * Exact for every span the table takes, a nested one and one of no length among them (the table's own test on both sides,
 * `pausesOverlap`); in a valid journal the list it keeps holds one pause at most.
 */
function overlapIssues(pauses: readonly DayPause[]): Issue[] {
  const issues: Issue[] = []
  const byStart = pauses.map((pause, index) => ({ pause, index })).sort((a, b) => a.pause.account_id.localeCompare(b.pause.account_id) || Date.parse(a.pause.paused_at) - Date.parse(b.pause.paused_at))
  let open: { readonly pause: DayPause; readonly index: number }[] = []
  for (const one of byStart) {
    // An earlier pause over by this one's start meets none after it either: they all begin later still.
    open = open.filter(({ pause }) => pause.account_id === one.pause.account_id && Date.parse(pause.ended_at ?? pause.ends_at) > Date.parse(one.pause.paused_at))
    if (open.some(({ pause }) => pausesOverlap(pause, one.pause))) {
      issues.push({ path: ['day_pauses', one.index, 'paused_at'], message: `two pauses of one account overlap on ${one.pause.broker_day} — this backup is damaged` })
    }
    open.push(one)
  }
  return issues
}

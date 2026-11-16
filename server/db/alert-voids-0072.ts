import type { Db } from './connection.ts'

/**
 * **The guard's rows of 2026-11-16 on 53270668 measured on a day start of 4.92 — voided by migration 0072** (HOTFIX-BASIS-1;
 * his rulings of 2026-11-17; D-1007, D-1008). Nothing is deleted: each row gets an `alert_voids` row and is counted by
 * no reader again.
 *
 * The `.sql` voids exactly what `voidsOf` names — one rule in two languages, a parity test runs both. This one is what
 * `pnpm db:migrate` prints before applying (each row: rule, level, broker time — his Q1), and what a restore of a backup
 * from before 0072 voids again (`restore-guard.ts`).
 *
 * **Bounded by its own rows**, so it can never match a row written after the fix: that login, that broker day, inside
 * the window from the first R1 measured on 492 to the first R30 after it measured on the true 1,000,000 — the read was
 * the same for the whole window (the deals cache kept it until its key changed). Without both anchors, nothing.
 */
export const ALERT_VOIDS_MIGRATION = '0072_alert_voids.sql'
export const VOID_DECISION = 'D-1008'
export const VOID_LOGIN = 53_270_668
export const VOID_DAY = '2026-11-16'
const FALSE_BASE_MINOR = 492
const TRUE_BASE_MINOR = 1_000_000

/**
 * The rules whose judgment sizes from the day's start, read rule by rule: R1 its limit; R4 the per-trade risk; R9 and
 * R11 the budget and its room; R13, R13a, R13b the lock's trigger; R15 the day's frozen figures; R25 the base risk;
 * R27 and R28 the prop limits (on the start, or on the equity — then the row names another basis and stays); R30 the
 * daily ceiling. Not R10 or R12 (legs and break-even), not R3 (whether a budget is SET), nor any rule of no money.
 */
const SIZED_FROM_THE_START: ReadonlySet<string> = new Set(['R1', 'R4', 'R9', 'R11', 'R13', 'R13a', 'R13b', 'R15', 'R25', 'R27', 'R28', 'R30'])
/** Where a rule's row names the start it was measured against: there, it is voided only on the false one. */
const BASE_KEY: Readonly<Record<string, string>> = {
  R1: 'balance_at_day_start_minor', R15: 'balance_at_day_start_minor', R27: 'basis_minor', R28: 'basis_minor', R30: 'base_minor',
}

const WHY = {
  'sized-from-the-start': 'Measured on a day start of 4.92: MetaTrader\'s balance held a close its deal history did not yet, and the guard kept that read until its key changed (HOTFIX-BASIS-1).',
  'after-a-voided-limit': 'Judged against the day\'s R1 limit, which is itself voided (HOTFIX-BASIS-1).',
  'counts-the-voided': 'The day\'s summary counts the voided rows with the rest (HOTFIX-BASIS-1).',
} as const

export interface AlertLike {
  readonly id: string
  readonly account_id: string
  readonly rule: string
  readonly level: number
  readonly subject: string
  readonly step: number
  readonly broker_day: string
  readonly broker_time: string
  readonly measured: Readonly<Record<string, unknown>>
}

export interface PlannedVoid {
  readonly alert_id: string
  readonly decision: string
  readonly reason: string
  readonly evidence: Readonly<Record<string, string | number>>
}

/** The voids 0072 writes among these alerts — `loginOf` names each account's MetaTrader login. */
export function voidsOf(alerts: readonly AlertLike[], loginOf: (accountId: string) => number | null): PlannedVoid[] {
  const theirs = alerts.filter((alert) => alert.broker_day === VOID_DAY && loginOf(alert.account_id) === VOID_LOGIN)
  return [...new Set(theirs.map((alert) => alert.account_id))].flatMap((accountId) => voidsOfAccount(theirs.filter((alert) => alert.account_id === accountId)))
}

function voidsOfAccount(day: readonly AlertLike[]): PlannedVoid[] {
  const earliest = (rows: readonly AlertLike[]): string | null => rows.map((row) => row.broker_time).sort()[0] ?? null
  const from = earliest(day.filter((row) => row.rule === 'R1' && row.measured.balance_at_day_start_minor === FALSE_BASE_MINOR))
  if (from === null) return []
  const to = earliest(day.filter((row) => row.rule === 'R30' && row.subject === '' && row.measured.base_minor === TRUE_BASE_MINOR && row.broker_time > from))
  if (to === null) return []
  const evidence = (why: keyof typeof WHY) => ({ false_base_minor: FALSE_BASE_MINOR, true_base_minor: TRUE_BASE_MINOR, from, to, why })
  const planned = (rows: readonly AlertLike[], why: keyof typeof WHY): PlannedVoid[] =>
    rows.map((row) => ({ alert_id: row.id, decision: VOID_DECISION, reason: WHY[why], evidence: evidence(why) }))

  const sized = day.filter((row) => row.broker_time >= from && row.broker_time < to && SIZED_FROM_THE_START.has(row.rule) && onTheFalseStart(row))
  const voided = new Set(sized.map((row) => row.id))
  const limits = day.filter((row) => row.rule === 'R1' && row.step === 100)
  const limitGone = limits.length > 0 && limits.every((row) => voided.has(row.id))
  const after = limitGone ? day.filter((row) => row.rule === 'R2') : []
  const summary = sized.length + after.length > 0 ? day.filter((row) => row.rule === 'R18') : []
  return [...planned(sized, 'sized-from-the-start'), ...planned(after, 'after-a-voided-limit'), ...planned(summary, 'counts-the-voided')]
}

function onTheFalseStart(row: AlertLike): boolean {
  const key = BASE_KEY[row.rule]
  return key === undefined || row.measured[key] === FALSE_BASE_MINOR
}

type StoredAlert = AlertLike & { readonly occurred_at: string }

/** His rows of that day as the journal holds them — what `db:migrate` prints the voids of before 0072 runs. */
export function plannedVoids(db: Db): { readonly voids: PlannedVoid[]; readonly alerts: ReadonlyMap<string, StoredAlert> } {
  const rows = (db.prepare(
    `SELECT e.id, e.account_id, e.rule, e.level, e.subject, e.step, e.broker_day, e.broker_time, e.occurred_at, e.measured
       FROM alert_events e JOIN accounts a ON a.id = e.account_id
      WHERE a.mt5_account_number = ? AND e.broker_day = ? ORDER BY e.broker_time, e.id`,
  ).all(VOID_LOGIN, VOID_DAY) as (Omit<StoredAlert, 'measured'> & { measured: string })[])
    .map((row) => ({ ...row, measured: JSON.parse(row.measured) as Record<string, unknown> }))
  return { voids: voidsOf(rows, () => VOID_LOGIN), alerts: new Map(rows.map((row) => [row.id, row])) }
}

/**
 * **What `db:migrate` says before 0072 runs** (his Q1: each row it voids — rule, level, time — not only the count), and
 * the count it must then have applied. His local time is the alert's own `occurred_at`; the broker's is beside it.
 */
export function describeVoids(db: Db): { readonly lines: string[]; readonly count: number } {
  const { voids, alerts } = plannedVoids(db)
  const near = windowNeighbours(db, voids)
  const each = voids.map((planned) => {
    const alert = alerts.get(planned.alert_id)
    return alert === undefined ? planned.alert_id : `${alert.rule} level ${String(alert.level)} at ${alert.occurred_at} (broker ${alert.broker_time}) — ${String(planned.evidence.why)}`
  })
  return {
    count: voids.length,
    lines: [
      `0072 voids ${String(voids.length)} alert row(s) of ${String(VOID_LOGIN)} on broker day ${VOID_DAY} (${VOID_DECISION}) — kept, with their evidence, and counted nowhere:`,
      ...each.map((line) => `  ${line}`),
      `in that window: ${String(near.legs)} pyramid leg(s); profit-lock days that day: ${String(near.lockDays)}`,
    ],
  }
}

/** How many voids the journal holds — after 0072, what `describeVoids` said it would write. */
export function countVoids(db: Db): number {
  return (db.prepare('SELECT COUNT(*) AS n FROM alert_voids').get() as { n: number }).n
}

/** What else lies in the window, said beside the voids: a leg or a lock day there would rest on the false start too. */
export function windowNeighbours(db: Db, voids: readonly PlannedVoid[]): { readonly legs: number; readonly lockDays: number } {
  const first = voids[0]
  if (first === undefined) return { legs: 0, lockDays: 0 }
  const { from, to } = first.evidence
  const accounts = 'SELECT id FROM accounts WHERE mt5_account_number = ?'
  const legs = db.prepare(`SELECT COUNT(*) AS n FROM pyramid_legs WHERE account_id IN (${accounts}) AND broker_day = ? AND broker_time >= ? AND broker_time < ?`)
    .get(VOID_LOGIN, VOID_DAY, from, to) as { n: number }
  const locks = db.prepare(`SELECT COUNT(*) AS n FROM profit_lock_days WHERE account_id IN (${accounts}) AND broker_day = ?`).get(VOID_LOGIN, VOID_DAY) as { n: number }
  return { legs: legs.n, lockDays: locks.n }
}

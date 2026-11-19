import { ownOrdersOf } from './executor/plan-orders.ts'
import { awaitsTrigger } from './plan-trigger.ts'
import type { ExecutorOrder } from './schemas/executor-order.ts'

/**
 * **When an open plan closes by itself — one rule, in place of the morning sweep** (UX-11 item 14 and its amendment; the
 * owner's plan-mode rulings of 2026-11-19; D-1030). Pure (rule 8): the pass reads the facts and the clock, this judges.
 *
 * **Never** a plan whose order is, or may be, in MetaTrader — live, waiting for its answer, being cancelled, of unknown
 * outcome — nor one that filled (`ownOrdersOf`, UX-9's own judgement, first): an order is the broker's, and a closure
 * would cancel it. The pass also never offers a plan holding a MetaTrader ticket (the broker's state closes it, D-359)
 * or a decided either/or alternative.
 *
 * **(a) Its order existed and ended** — expired, cancelled (by him or a day rule), removed by its price — and nothing was
 * sent after it: closed `ENDED_GRACE_MS` after the plan's last order activity (its rows' `updated_at`: an answer, a
 * cancel — a late one only delays the close), as EXPIRED «منقضی شد» when that order's end was its time, else LAPSED.
 * The fifteen minutes are the grace to send again, not a read interval: the ledger learns an end from the EA's answer.
 *
 * **(b) Never placed** — no order, or only refusals — LAPSED «بسته شد — فرستاده نشد»: (i) at its own «خروج تا» minute, his
 * clock, on the day it was written, when that minute comes after it was written; else (iii) a prep-born plan still
 * waiting for «تریگر زد» at its broker day's end − 15 (no close while the broker's clock is unknown); else (ii) the
 * account's minutes (`plan_lapse_minutes`, 60) after it was written, last edited or triggered.
 *
 * **No plan outlives its day** — the sweep's own rule (PLAN-SWEEP: a plan is day-scoped), kept as the outer bound:
 * whatever the rule, it closes at its day's end. **A reopen restarts it** («باز کردن دوباره» after a close): reopen +
 * the grace for (a), reopen + the account's minutes for (b), and the day's end no longer binds it — he reopened it
 * knowing the day.
 */
export const ENDED_GRACE_MS = 15 * 60_000
/** A prep-born plan waiting for its trigger is closed this long before its broker day's end — a send's own cap (S6). */
export const TRIGGER_DAY_MARGIN_MS = 15 * 60_000

export type LapseSource = 'EXPIRED' | 'LAPSED'
export type LapseRule = 'ended' | 'exit-by' | 'trigger-day' | 'written' | 'day-end' | 'reopened'

export interface Lapse {
  /** The instant it closes, epoch ms — the pass closes it once now has reached it. */
  readonly at: number
  readonly source: LapseSource
  /** Which rule set the moment — for the tests and the D-row, never shown. */
  readonly rule: LapseRule
}

export interface LapsePlan {
  readonly created_at: string
  readonly updated_at: string
  readonly triggered_at: string | null
  readonly trigger_required: 1 | null
}

export interface LapseFacts {
  /** The account's `plan_lapse_minutes`. */
  readonly lapseMinutes: number
  /** Its «خروج تا» on his clock, on the day it was written (`exitByInstant`), epoch ms; null when it has none. */
  readonly exitByMs: number | null
  /** The end of its day — its broker day by the measured clock, his local day with no login — epoch ms; null unknown. */
  readonly dayEndMs: number | null
  /** Its last «باز کردن دوباره», epoch ms; null when never reopened. */
  readonly reopenedMs: number | null
}

type Judged = Parameters<typeof ownOrdersOf>[0][number] & Pick<ExecutorOrder, 'updated_at'>

/**
 * **What the day's deals say of the plan's orders** — the `ORDER:<n>` of every deal of the guard's latest read and when
 * it was read (the executor's `dealtOf`). Null when not known: no judging yet, or its deals read failed.
 */
export interface Dealt {
  readonly tickets: ReadonlySet<string>
  readonly atMs: number
}

const ms = (at: string): number => Date.parse(at)
const ENDED_ORDER = new Set<string>(['REMOVED', 'EXPIRED'])

export function lapseOf(plan: LapsePlan, orders: readonly Judged[], dealt: Dealt | null, facts: LapseFacts): Lapse | null {
  if (!ownOrdersOf(orders, dealt?.tickets ?? new Set()).pass) return null
  const existed = orders.filter((order) => ENDED_ORDER.has(order.status))
  // A day-end bound never before the plan was written: one filed on an earlier day's tab closes at once, at its writing.
  const bound = (lapse: Lapse): Lapse => facts.reopenedMs === null && facts.dayEndMs !== null && facts.dayEndMs < lapse.at
    ? { ...lapse, at: Math.max(facts.dayEndMs, ms(plan.created_at)), rule: 'day-end' } : lapse
  const lastOrder = Math.max(...orders.map((order) => ms(order.updated_at)))

  if (existed.length > 0) {
    // An order MetaTrader held may have filled in part while the EA was off, and been answered REMOVED or EXPIRED all the
    // same (D-718): its end is trusted only against a read of the day's deals made after it (reviewer's M1).
    if (existed.some((order) => order.order_ticket !== null) && (dealt === null || dealt.atMs < lastOrder)) return null
    const newest = existed.reduce((a, b) => (ms(b.created_at) > ms(a.created_at) ? b : a))
    const source: LapseSource = newest.status === 'EXPIRED' ? 'EXPIRED' : 'LAPSED'
    const last = Math.max(lastOrder, facts.reopenedMs ?? -Infinity)
    return bound({ at: last + ENDED_GRACE_MS, source, rule: facts.reopenedMs !== null && facts.reopenedMs >= last ? 'reopened' : 'ended' })
  }

  const span = facts.lapseMinutes * 60_000
  // What he did last: wrote it, edited it, pressed «تریگر زد», or sent it and was refused (reviewer's M3).
  const touched = Math.max(ms(plan.created_at), ms(plan.updated_at), plan.triggered_at === null ? -Infinity : ms(plan.triggered_at), lastOrder)
  if (facts.reopenedMs !== null) return { at: Math.max(facts.reopenedMs, touched) + span, source: 'LAPSED', rule: 'reopened' }
  if (facts.exitByMs !== null && facts.exitByMs > ms(plan.created_at)) return bound({ at: facts.exitByMs, source: 'LAPSED', rule: 'exit-by' })
  if (awaitsTrigger(plan)) {
    // Never before it was written: a prep plan filed on an earlier day's tab closes at once, at its writing (reviewer).
    return facts.dayEndMs === null ? null : { at: Math.max(facts.dayEndMs - TRIGGER_DAY_MARGIN_MS, ms(plan.created_at)), source: 'LAPSED', rule: 'trigger-day' }
  }
  return bound({ at: touched + span, source: 'LAPSED', rule: 'written' })
}

/**
 * **A plan's «خروج تا» as an instant** — the minute of his clock on the local day it was written (`exit_by_minute` is
 * his clock, PLAN-3). Local getters, as `localDay`: the process's own zone is his.
 */
export function exitByInstant(createdAt: string, exitByMinute: number | null): number | null {
  if (exitByMinute === null) return null
  const at = new Date(createdAt)
  at.setHours(Math.floor(exitByMinute / 60), exitByMinute % 60, 0, 0)
  return at.getTime()
}

/**
 * **Why a plan that closed by itself did** — said on its card (§135): never sent; sent and refused every time, so no
 * order was ever placed; or its order existed, ended, and was not sent again.
 */
export type LapseCause = 'unsent' | 'unplaced' | 'ended'

export function lapseCauseOf(orders: readonly Pick<ExecutorOrder, 'status'>[]): LapseCause {
  if (orders.some((order) => ENDED_ORDER.has(order.status))) return 'ended'
  return orders.length === 0 ? 'unsent' : 'unplaced'
}

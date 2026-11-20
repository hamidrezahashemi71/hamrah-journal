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
 * **Two causes of its own come first in (b)** (PLAN-CANCEL-1A, his rulings and answers of 2026-11-20, D-1045):
 * - **STRUCTURAL «لغو ساختاری»** at the minute its structural cancel was touched — the engine's STRUCTURAL_CANCEL of the
 *   level it holds now (`liveTouchMs`, data-integrity-reviewer's M2) — unless he reopened it after that touch («باز کردن
 *   دوباره» says "keep it": the cancel is spent, D-860's "kept once"), or (b) had closed it earlier (a journal catching up
 *   closes by whichever came first). A plan whose order ended stays (a)'s (scope-warden: "a plan never sent"); a hand hold
 *   still holds it to its day's end, and a release after the touch closes it at the release, never backdated.
 * - **EXPIRED «منقضی شد»** at its own «ساعت انقضا» (`ownExpiryMs`, the broker's clock), when that comes after the moment
 *   he set it — the plan's own time replaces (i)–(iii) for it; a time already past when he wrote it is no rule of it;
 *   with no broker clock, nothing earlier than its day's end. After a reopen, the reopen's clock, as for «خروج تا».
 *
 * **No plan outlives its day** — the sweep's own rule (PLAN-SWEEP: a plan is day-scoped), kept as the outer bound:
 * whatever the rule, it closes at its day's end. **A reopen restarts it** («باز کردن دوباره» after a close): reopen +
 * the grace for (a), reopen + the account's minutes for (b), and the day's end no longer binds it — he reopened it
 * knowing the day.
 *
 * **Two holds** (UX-11A2, item 14's (iv) and the reviewer's M4 on this rule; his answers of 2026-11-19, D-1037):
 * - **while he is editing it or its send dialog is open** (`held: 'edit'`, the client's ping, held in memory) — never
 *   closed under him, whatever the rule says; the rule applies again once the ping stops;
 * - **while he says he placed it by hand in MetaTrader** (`held: 'hand'`, `plan_hand_holds`, 0078) — the journal does not
 *   know his hand-placed order until the sync links it, so the plan waits to its day's end (never past it), when it
 *   closes «بسته شد»; an order of its own that may be in MetaTrader still comes first, and the hold never moves a close
 *   earlier than the rule's own (a plan reopened after its day keeps its reopen's clock). His release is one more "last
 *   act" (`releasedMs`): the minutes of (b)(ii) and the grace of (a) run again from it, as from a reopen, and a fixed
 *   instant past by then (exit-by, the trigger's day, the day's end) closes it at the release — never backdated.
 */
export const ENDED_GRACE_MS = 15 * 60_000
/** A prep-born plan waiting for its trigger is closed this long before its broker day's end — a send's own cap (S6). */
export const TRIGGER_DAY_MARGIN_MS = 15 * 60_000

export type LapseSource = 'EXPIRED' | 'LAPSED' | 'STRUCTURAL'
export type LapseRule = 'ended' | 'exit-by' | 'trigger-day' | 'written' | 'day-end' | 'reopened' | 'held-by-hand' | 'structural' | 'own-expiry'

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
  /**
   * Its «ساعت انقضا»: the instant it falls — the broker's clock, on the broker day it was written (`ownExpiryMs`) — and
   * when he last set it (its history's line, never backdated past it — reviewer's minor 7); `'no-clock'` while the
   * broker's clock is unknown (then nothing earlier than its day's end closes it — the general minutes would close it
   * before the time he wrote); null when it has none.
   */
  readonly ownExpiry: { readonly atMs: number; readonly setMs: number } | 'no-clock' | null
  /**
   * When its structural cancel was touched — the STRUCTURAL_CANCEL the engine kept, **only if it is the touch of the level
   * the plan holds now**, on the side it is read on now, after that level was set (`liveTouchMs`, reviewer's M2): a touch
   * of a level he has since replaced is history and closes nothing. Epoch ms; null: none.
   */
  readonly structuralMs: number | null
  /** The end of its day — its broker day by the measured clock, his local day with no login — epoch ms; null unknown. */
  readonly dayEndMs: number | null
  /** Its last «باز کردن دوباره», epoch ms; null when never reopened. */
  readonly reopenedMs: number | null
  /** Held open now: he is editing it or its send dialog is open (`edit`), or he placed it by hand (`hand`); null when not. */
  readonly held: 'edit' | 'hand' | null
  /** When he last released a hand hold — one more last act; null when never held, or held now. */
  readonly releasedMs: number | null
  /**
   * The end a hand hold keeps it open to: its day's end by the measured clock, else his local midnight after its day —
   * never none, so a hold never outlives its day where the broker's clock was never measured (reviewer's m1).
   */
  readonly holdEndMs: number
}

type Judged = Parameters<typeof ownOrdersOf>[0][number] & Pick<ExecutorOrder, 'updated_at'>

/**
 * **What the day's deals say of the plan's orders** — the `ORDER:<n>` of every deal of the guard's latest read, and when
 * that read was asked for (the executor's `dealtOf`). Null when not known: no judging yet, or its deals read failed.
 */
export interface Dealt {
  readonly tickets: ReadonlySet<string>
  /** The deals read's own moment — never the judging's, which moves every tick while the read is kept (DEALS-1, D-1048). */
  readonly dealsAtMs: number
}

const ms = (at: string): number => Date.parse(at)
const ENDED_ORDER = new Set<string>(['REMOVED', 'EXPIRED'])

export function lapseOf(plan: LapsePlan, orders: readonly Judged[], dealt: Dealt | null, facts: LapseFacts): Lapse | null {
  if (!ownOrdersOf(orders, dealt?.tickets ?? new Set()).pass) return null
  if (facts.held === 'edit') return null // never under him (item 14 (iv))
  const lapse = ruleOf(plan, orders, dealt, facts)
  // Held by hand: to its day's end and never past it — what an order of its own still waits for, it waits for too. Never
  // earlier than the rule's own moment: a plan reopened after its day keeps its reopen's clock (reviewer's M1).
  if (facts.held !== 'hand' || lapse === null) return lapse
  const end = Math.max(facts.holdEndMs, ms(plan.created_at))
  return lapse.at >= end ? lapse : { at: end, source: 'LAPSED', rule: 'held-by-hand' }
}

/** The rule itself, holds aside — (a), then (b)'s three, bound by the day. */
function ruleOf(plan: LapsePlan, orders: readonly Judged[], dealt: Dealt | null, facts: LapseFacts): Lapse | null {
  const existed = orders.filter((order) => ENDED_ORDER.has(order.status))
  // A day-end bound never before the plan was written: one filed on an earlier day's tab closes at once, at its writing.
  const released = facts.releasedMs ?? -Infinity
  const bound = (lapse: Lapse): Lapse => facts.reopenedMs === null && facts.dayEndMs !== null && facts.dayEndMs < lapse.at
    ? { ...lapse, at: Math.max(facts.dayEndMs, ms(plan.created_at), released), rule: 'day-end' } : lapse
  const lastOrder = Math.max(...orders.map((order) => ms(order.updated_at)))

  if (existed.length > 0) {
    // An order MetaTrader held may have filled in part while the EA was off, and been answered REMOVED or EXPIRED all the
    // same (D-718): its end is trusted only against a read of the day's deals made after it (reviewer's M1) — strictly
    // after: the simulator's clock steps in whole minutes, so a read and a later end can share one stamp (DEALS-1).
    if (existed.some((order) => order.order_ticket !== null) && (dealt === null || dealt.dealsAtMs <= lastOrder)) return null
    const newest = existed.reduce((a, b) => (ms(b.created_at) > ms(a.created_at) ? b : a))
    const source: LapseSource = newest.status === 'EXPIRED' ? 'EXPIRED' : 'LAPSED'
    const last = Math.max(lastOrder, facts.reopenedMs ?? -Infinity, facts.releasedMs ?? -Infinity)
    return bound({ at: last + ENDED_GRACE_MS, source, rule: facts.reopenedMs !== null && facts.reopenedMs >= last ? 'reopened' : 'ended' })
  }

  // What he did last: wrote it, edited it, pressed «تریگر زد», or sent it and was refused (reviewer's M3).
  const touched = Math.max(ms(plan.created_at), ms(plan.updated_at), plan.triggered_at === null ? -Infinity : ms(plan.triggered_at), lastOrder, facts.releasedMs ?? -Infinity)
  const rest = neverPlaced(plan, facts, touched, released, bound)
  // Its structural cancel touched, and not reopened since: void, at the touch's minute (PLAN-CANCEL-1A) — unless (b) had
  // already closed it earlier: a journal catching up after a while off closes it by whichever came first (reviewer's 6).
  if (facts.structuralMs === null || facts.structuralMs <= (facts.reopenedMs ?? -Infinity)) return rest
  const structural = bound({ at: Math.max(facts.structuralMs, released), source: 'STRUCTURAL', rule: 'structural' })
  return rest !== null && rest.at < structural.at ? rest : structural
}

/** (b) itself — the reopen's clock, its own «ساعت انقضا», «خروج تا», the trigger's day, the minutes. */
function neverPlaced(plan: LapsePlan, facts: LapseFacts, touched: number, released: number, bound: (lapse: Lapse) => Lapse): Lapse | null {
  const span = facts.lapseMinutes * 60_000
  if (facts.reopenedMs !== null) return { at: Math.max(facts.reopenedMs, touched) + span, source: 'LAPSED', rule: 'reopened' }
  // Its own «ساعت انقضا»: the plan's time replaces the general rule for it (his answer of 2026-11-20) — never closed
  // before he set it; with no broker clock, nothing earlier than its day's end.
  const own = facts.ownExpiry
  if (own === 'no-clock') return facts.dayEndMs === null ? null : { at: Math.max(facts.dayEndMs, ms(plan.created_at), released), source: 'LAPSED', rule: 'day-end' }
  // Only a time after the moment he set it is its rule (the reviewer's minor 2): a time already past when written, on a
  // create or an edit alike, is no rule of it — the general one is, and the send dialog says the time is past.
  if (own !== null && own.atMs > own.setMs) return bound({ at: Math.max(own.atMs, released), source: 'EXPIRED', rule: 'own-expiry' })
  if (facts.exitByMs !== null && facts.exitByMs > ms(plan.created_at)) return bound({ at: Math.max(facts.exitByMs, released), source: 'LAPSED', rule: 'exit-by' })
  if (awaitsTrigger(plan)) {
    // Never before it was written: a prep plan filed on an earlier day's tab closes at once, at its writing (reviewer).
    return facts.dayEndMs === null ? null : { at: Math.max(facts.dayEndMs - TRIGGER_DAY_MARGIN_MS, ms(plan.created_at), released), source: 'LAPSED', rule: 'trigger-day' }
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

import { DAY_SECONDS, brokerMidnight } from '../../shared/broker-day.ts'
import { offsetFor } from '../../shared/clock-history.ts'
import { liveTouchMs, ownExpiryMs } from '../../shared/plan-cancel.ts'
import { exitByInstant, lapseOf, type Dealt, type LapseFacts } from '../../shared/plan-lapse.ts'
import type { PlanHandHold } from '../../shared/schemas/plan-hand-hold.ts'
import type { Account } from '../../shared/schemas/account.ts'
import type { Card } from '../../shared/schemas/card.ts'
import { nowIsoWithOffset } from '../../shared/time.ts'
import type { Db } from '../db/connection.ts'
import { listAccounts } from '../repository/accounts.ts'
import { listOffsetsFor } from '../repository/broker-clock-offsets.ts'
import { getGuardSettings } from '../repository/guard-settings.ts'
import { listLapseCandidates } from '../repository/plan-lapse.ts'
import { closeOwn } from '../repository/plan-closures.ts'
import { structuralTouchOf } from '../repository/plan-condition-events.ts'
import { levelsSetAtOf } from '../repository/plan-levels.ts'

/**
 * **Plans close by themselves** (UX-11 item 14 and its amendment, D-1030) — run by the server's one loop on every tick,
 * in place of the morning sweep (whose `stale_plans` it replaces), whether or not a guard runs. Each open plan is judged
 * by `lapseOf` and, once its moment has come, closed as EXPIRED or LAPSED by `system`, in one transaction with its
 * history line — the moment it lapsed its `closed_at`, the moment it was written its line's. **Once, by construction**:
 * a closed plan is no longer open, so the next tick finds nothing; the pass keeps no memory beyond the refusals it told.
 *
 * In the simulator too, on the replay's clock (`sim-time.ts`: the SIM journal's now is the simulated instant), so a
 * played day's plans close as his would — at the latest at the day's turn (the sweep's job there, D-746). The tick
 * itself runs on real time. **Off under `HAMRAH_PLAN_LAPSE=off`** — what
 * every test server and the OPT fixture set (`playwright.config.ts`, `opt/lib/harness.ts`): their passes run, and
 * fixture plans written hours "ago" would close within five seconds.
 */
export interface LapsePass {
  /** Returns how many plans it closed — for the tests; the loop ignores it. */
  tick(now: Date): number
}

export interface LapseDeps {
  readonly db: Db
  readonly newId: () => string
  /** The day's deals by the guard's last read of the account, and when — what S7 reads (D-1013, M-B); null not known. */
  readonly dealtOf: (accountId: string) => Dealt | null
  /** A plan he has in front of him — editing it, or its send dialog open (UX-11A2, `holds.ts`); none held when absent. */
  readonly editHeld?: (cardId: string) => boolean
  readonly report?: (cause: unknown) => void
}

export const planLapseEnabled = (env: NodeJS.ProcessEnv): boolean => env.HAMRAH_PLAN_LAPSE?.trim().toLowerCase() !== 'off'

/**
 * **The end of a plan's day, as an instant** — the broker's midnight after its broker day, by the offset in force then
 * (`offsetFor` of that midnight, the codebase's placement rule — a plan from before a clock change ends by its own day's
 * clock, the later offset on the day the clock changed; today's is the latest measurement, as `accountBrokerDay` reads;
 * reviewer's m3); his local midnight after it for an account bound to no login. Null: a login whose clock was never
 * measured.
 */
export function dayEndMs(db: Db, account: Account, day: string): number | null {
  const login = account.mt5_account_number
  if (login === null) return localDayEndMs(day)
  const [first, ...rest] = listOffsetsFor(db, account.id, login)
  if (first === undefined) return null
  // The offset in force at the day's end — the next midnight's: on a day the clock changed, the later one (reviewer).
  const end = brokerMidnight(day) + DAY_SECONDS
  const { offset_minutes: offset } = offsetFor(end, [first, ...rest])
  return (end - offset * 60) * 1000
}

/**
 * **The broker's offset from UTC on the day a plan was written** — what its own «ساعت انقضا» is read with (PLAN-CANCEL-1A,
 * `ownExpiryMs`): the measurement in force on that date (`offsetFor`, the codebase's placement rule). Null with no login
 * or no measurement: a broker minute means nothing without the broker's clock.
 */
export function writtenOffsetOf(db: Db, account: Account, createdAt: string): number | null {
  const login = account.mt5_account_number
  if (login === null) return null
  const [first, ...rest] = listOffsetsFor(db, account.id, login)
  if (first === undefined) return null
  const created = Math.floor(Date.parse(createdAt) / 1000)
  // Chosen twice: the broker date the first guess places it on may be the neighbour's on a clock-change day (reviewer's 5).
  const guess = offsetFor(created + first.offset_minutes * 60, [first, ...rest]).offset_minutes
  return offsetFor(created + guess * 60, [first, ...rest]).offset_minutes
}

/**
 * **PLAN-CANCEL-1A's two facts** (D-1045): its own «ساعت انقضا» as an instant on the broker's clock, with the moment he set
 * it; and its structural cancel's touch — only that of the level it holds now, after that level was set (`liveTouchMs`).
 */
function cancelFactsOf(db: Db, account: Account, plan: Card): Pick<LapseFacts, 'ownExpiry' | 'structuralMs'> {
  const setAt = levelsSetAtOf(db, plan.id)
  const created = Date.parse(plan.created_at)
  const minute = plan.plan_expiry_broker_minute
  const at = ownExpiryMs(created, minute, writtenOffsetOf(db, account, plan.created_at))
  const ownExpiry = minute === null ? null : at === null ? 'no-clock' as const : { atMs: at, setMs: setAt.expiry === null ? created : Date.parse(setAt.expiry) }
  const since = setAt.structural == null ? created : Math.max(created, Date.parse(setAt.structural))
  return { ownExpiry, structuralMs: liveTouchMs(structuralTouchOf(db, plan.id), plan, since) }
}

/** The two holds as the rule reads them (D-1037): his screen first, then his hand; a released hold its release's moment. */
function holdsOf(editing: boolean, hand: PlanHandHold | null): Pick<LapseFacts, 'held' | 'releasedMs'> {
  const releasedMs = hand?.released_at == null ? null : Date.parse(hand.released_at)
  return { held: editing ? 'edit' : hand !== null && hand.released_at === null ? 'hand' : null, releasedMs }
}

/** His local midnight after a journal day — a plan's day's end where no broker clock speaks for it. */
function localDayEndMs(day: string): number {
  const [year = 0, month = 0, date = 0] = day.split('-').map(Number)
  return new Date(year, month - 1, date + 1).getTime()
}

export function createLapsePass(deps: LapseDeps): LapsePass {
  const { db, newId } = deps
  const report = deps.report ?? console.error
  // A plan its writer refuses (a rule this did not foresee) is told once, not every five seconds — the sweep's way.
  const told = new Set<string>()
  return {
    tick(now) {
      let closed = 0
      for (const account of listAccounts(db)) {
        if (account.archived_at !== null) continue
        const lapseMinutes = getGuardSettings(db, account.id).plan_lapse_minutes
        const dealt = deps.dealtOf(account.id)
        for (const { plan, orders, reopenedMs, hand } of listLapseCandidates(db, account.id)) {
          const dayEnd = dayEndMs(db, account, plan.day)
          const facts: LapseFacts = {
            lapseMinutes, exitByMs: exitByInstant(plan.created_at, plan.exit_by_minute), dayEndMs: dayEnd, reopenedMs,
            ...cancelFactsOf(db, account, plan),
            // A hand hold's end: its broker day's, else his local midnight after its day (reviewer's m1).
            holdEndMs: dayEnd ?? localDayEndMs(plan.day), ...holdsOf(deps.editHeld?.(plan.id) === true, hand),
          }
          const lapse = lapseOf(plan, orders, dealt, facts)
          if (lapse === null || lapse.at > now.getTime()) continue
          try {
            closeOwn(db, plan.id, lapse.source, { id: newId(), at: nowIsoWithOffset(now), closedAt: nowIsoWithOffset(new Date(lapse.at)) }, { by: 'system' })
            closed += 1
          } catch (cause: unknown) {
            if (!told.has(plan.id)) report(cause)
            told.add(plan.id)
          }
        }
      }
      return closed
    },
  }
}

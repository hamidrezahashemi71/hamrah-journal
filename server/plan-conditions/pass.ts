import { brokerDayOfUnix, brokerNowUnix } from '../../shared/broker-day.ts'
import { clockBasis } from '../../shared/clock-history.ts'
import { triggersOf, type MarketNow, type PlanToWatch } from '../../shared/plan-conditions/evaluate.ts'
import { planToWatch } from '../../shared/plan-conditions/watch.ts'
import type { Dealt } from '../../shared/plan-lapse.ts'
import type { LivePosition } from '../../shared/schemas/live.ts'
import { PlanConditionEventSchema, type PlanCondition } from '../../shared/schemas/plan-condition.ts'
import { M1_SECONDS } from '../../shared/sp2l/bars.ts'
import { nowIsoWithOffset } from '../../shared/time.ts'
import type { Db } from '../db/connection.ts'
import { getAccount } from '../repository/accounts.ts'
import { listOffsetsFor } from '../repository/broker-clock-offsets.ts'
import { getInstrument } from '../repository/instruments.ts'
import { addPlanConditionEvent, firedConditionsOf } from '../repository/plan-condition-events.ts'
import { levelsSetAtOf } from '../repository/plan-levels.ts'
import { listScenarioMembers } from '../repository/scenario-groups.ts'
import type { Watched } from '../signals/pass.ts'
import { readWindow } from '../signals/read.ts'
import type { OhlcBarsSource } from '../terminal/bars-source.ts'
import { readJudgedQuote } from '../terminal/judged-quote.ts'
import type { QuoteSource } from '../terminal/quote-source.ts'
import { candidatesOf, type Candidate } from './candidates.ts'
import { judgesStructural } from './structural-gate.ts'

/**
 * **SIG-A's condition engine** (the owner's amendment of 2026-10-30, D-860) — one more pass on the server's one loop
 * (D-386), on the account the live guard watches, once per broker minute, as the shadow pass is.
 *
 * Each minute, for every plan it watches (`candidates.ts`), it reads MetaTrader's M1 bars of the plan's symbol through
 * the minute now forming — one read per symbol, from two and a half hours before the earliest plan was written, so
 * leg 2's M5 detector has its rows — and the quote when a position's 1R is still to come, and keeps each rule that fired
 * (`shared/plan-conditions/evaluate.ts`). A minute missed is caught up: the window is read whole every time, and a rule
 * already kept is not looked for again.
 *
 * **1R is the quote read once a minute** (scope-warden's cut: no second read path for a five-second sample).
 *
 * **Never an action.** No order, no stop move, no `alert_events` row, no toast, no Telegram (D-388, D-709) —
 * `server/signals/shadow-only.test.ts` holds what this folder may reach. **It runs in the simulator too**: a replayed day
 * is the same code on replayed bars (the owner's ruling); only the shadow detector and the proposal stay off there (D-856).
 */
export const LOOKBACK_SECONDS = 150 * 60
/**
 * Seven days at most of bars a minute. A plan whose window would reach further back — a position held longer — has its
 * bar rules judged no more: the window would no longer reach its save, and the first bar beyond its level, kept for good,
 * must be the first, never the first one still in reach (`data-integrity-reviewer`, D-866). Its 1R and exit still run.
 */
export const LONGEST_WINDOW_SECONDS = 7 * 86_400

/** Whether a plan's window still reaches back to its save, with leg 2's lookback. */
const reaches = (plan: PlanToWatch, brokerNow: number): boolean => plan.writtenAt - LOOKBACK_SECONDS >= brokerNow - LONGEST_WINDOW_SECONDS

export interface ConditionPassDeps {
  readonly db: Db
  readonly bars: OhlcBarsSource
  readonly quotes: QuoteSource
  /** The positions MetaTrader holds open on the watched login, as the guard last read them — null when it has not. */
  readonly positions: () => readonly LivePosition[] | null
  /** The day's deals by the guard's last read (the executor's `dealtOf`) — a structural cancel is judged only on a plan surely unfilled; none: none judged with a ticketed order. */
  readonly dealtOf?: (accountId: string) => Dealt | null
  readonly newId: () => string
  readonly report?: (cause: unknown) => void
}

export interface ConditionPass {
  /** The loop's call: one look at a time, never awaited by the loop. */
  tick(now: Date, watched: Watched | null): void
  /** One look, awaited — what `tick` runs. */
  look(now: Date, watched: Watched | null): Promise<void>
  /** When this run last kept a rule that fired: the day view re-reads when it moves (S4). Null until it has. */
  changedAt(): string | null
}

interface Watching extends Candidate {
  readonly plan: PlanToWatch
  readonly fired: ReadonlySet<PlanCondition>
}

const minuteOf = (time: number): number => time - (time % M1_SECONDS)

export function createConditionPass(deps: ConditionPassDeps): ConditionPass {
  const lastMinute = new Map<string, number>()
  const refused = new Set<string>()
  let changed: string | null = null
  let busy = false

  async function marketOf(accountId: string, login: number, symbol: string, watching: readonly Watching[], offset: number, brokerNow: number, now: Date, at: string) {
    const instrument = getInstrument(deps.db, accountId, symbol)
    if (instrument === null) return null
    const needsBars = watching.some(({ plan, fired, position }) => (plan.invalidation !== null && !fired.has('INVALIDATION')) || (plan.leg2 && position !== null && !fired.has('LEG2'))
      || (plan.structural !== null && position === null && !fired.has('STRUCTURAL_CANCEL')))
    const needsQuote = watching.some(({ plan, fired, position }) => plan.oneRScaled !== null && position !== null && !fired.has('ONE_R'))
    const earliest = Math.min(...watching.map(({ plan }) => plan.writtenAt)) - LOOKBACK_SECONDS
    const from = minuteOf(Math.max(earliest, brokerNow - LONGEST_WINDOW_SECONDS))
    const read = needsBars ? await readWindow(deps.bars, symbol, instrument.price_scale, from, minuteOf(brokerNow)) : null
    const quote = needsQuote ? await readJudgedQuote(deps.db, deps.quotes, { accountId, login, symbol, brokerOffsetMinutes: offset, now, at }) : null
    return {
      priceScale: instrument.price_scale,
      bars: read?.ok === true ? read.bars : null,
      quote: quote === null ? null : { bid: quote.bid_scaled, ask: quote.ask_scaled, time: brokerNow - quote.age_seconds },
    }
  }

  async function look(now: Date, watched: Watched | null): Promise<void> {
    if (watched === null) return
    const account = getAccount(deps.db, watched.accountId)
    if (account === null || account.archived_at !== null) return
    const offset = clockBasis(listOffsetsFor(deps.db, account.id, watched.login), null)?.storedFrom?.offset_minutes
    if (offset === undefined) return
    const brokerNow = brokerNowUnix(now, offset)
    const minute = Math.floor(brokerNow / M1_SECONDS)
    if (lastMinute.get(account.id) === minute) return
    lastMinute.set(account.id, minute)

    const localOffset = -now.getTimezoneOffset()
    const positions = deps.positions()
    const gate = { positionsRead: positions !== null, dealt: deps.dealtOf?.(account.id) ?? null, members: listScenarioMembers(deps.db, account.id) }
    const watching: Watching[] = candidatesOf(deps.db, account.id, brokerDayOfUnix(brokerNow), offset, positions).flatMap((candidate) => {
      // Each editable level from when he last set it (PLAN-CANCEL-1A, D-1044) — never on bars before his edit; its
      // structural cancel only on a plan surely unfilled (data-integrity-reviewer's M3).
      const watched = planToWatch(candidate.card, offset, localOffset, levelsSetAtOf(deps.db, candidate.card.id))
      const plan = watched === null || watched.structural === null || judgesStructural(deps.db, candidate, gate) ? watched : { ...watched, structural: null }
      return plan === null ? [] : [{ ...candidate, plan, fired: firedConditionsOf(deps.db, candidate.card.id) }]
    })
    const at = nowIsoWithOffset(now)
    const rows: { readonly key: string; readonly row: Record<string, unknown> }[] = []
    for (const symbol of new Set(watching.map(({ card }) => card.symbol))) {
      const ofSymbol = watching.filter(({ card }) => card.symbol === symbol)
      if (symbol === null || ofSymbol.length === 0) continue
      const market = await marketOf(account.id, watched.login, symbol, ofSymbol, offset, brokerNow, now, at)
      if (market === null) continue
      for (const { card, plan, fired, position } of ofSymbol) {
        const seen: MarketNow = { bars: reaches(plan, brokerNow) ? market.bars : null, position, quote: market.quote, brokerNow }
        for (const trigger of triggersOf(plan, seen, fired)) {
          rows.push({
            key: `${card.id}|${trigger.condition}`,
            row: {
              id: deps.newId(), account_id: account.id, card_id: card.id, symbol, side: plan.side, ...trigger, price_scale: market.priceScale,
              broker_offset_minutes: offset, broker_day: brokerDayOfUnix(trigger.fired_time), detected_at: at,
            },
          })
        }
      }
    }
    keep(rows, at)
  }

  function keep(rows: readonly { readonly key: string; readonly row: Record<string, unknown> }[], at: string): void {
    let added = false
    deps.db.transaction(() => {
      for (const { key, row } of rows) {
        // A row the schema refuses is said once and skipped — never a rollback that would cost every other plan's rule.
        const checked = PlanConditionEventSchema.safeParse(row)
        if (checked.success) added = addPlanConditionEvent(deps.db, checked.data) || added
        else refusedOnce(key, checked.error)
      }
    })()
    if (added) changed = at
  }

  function refusedOnce(key: string, cause: unknown): void {
    if (refused.has(key)) return
    refused.add(key)
    ;(deps.report ?? console.error)(new Error(`[plan-conditions] a rule that fired was refused and not kept: ${key}`, { cause }))
  }

  return {
    tick(now, watched) {
      if (busy) return
      busy = true
      void look(now, watched)
        .catch((cause: unknown) => { (deps.report ?? console.error)(cause) })
        .finally(() => { busy = false })
    },
    look,
    changedAt: () => changed,
  }
}

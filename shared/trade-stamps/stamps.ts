import { brokerSessionAt, minutesToNyOpen, type BrokerSessionId } from '../sessions/broker-session.ts'
import type { Measurement } from '../clock-history.ts'
import type { Card } from '../schemas/card.ts'
import type { Mood } from '../schemas/day-mood.ts'
import type { SurviveState } from '../schemas/survive.ts'
import { effectiveSetup } from '../setups/index.ts'
import { setupOutside } from '../survive/setup-lock.ts'
import { tradeOutcome } from '../trade-outcome.ts'
import { brokerWall, minutesBetween, moodAt, type BrokerWall, type MoodRow } from './broker-wall.ts'

/**
 * **What stood behind each trade when he took it** (GREEN-1, D-653) — derived on every read, stored nowhere, blocking
 * nothing. Pure: every card, mood and offset is an argument, and there is no clock.
 *
 * - `plan_age_min`: minutes from the linked plan's instant to the fill. No plan: null and `has_plan` false — never 0.
 * - `since_last_loss_min`: minutes from the latest losing result (`loss_minor > 0`) of the account and broker day that
 *   closed before the fill. None: null.
 * - `trade_no` and `streak_before`: the position's number in the broker day, and how the day's earlier positions that
 *   had closed by then ended — `W`, `L`, or `B` for a net of exactly zero.
 * - `session` and `minutes_to_ny_open`: by the broker's wall clock (`broker-session.ts`).
 * - `entry_mood`: the mood in force at the fill, on the tab the trade is filed on (`moodAt`) — known for a hand-typed
 *   trade too, which has no broker clock.
 *
 * **A pyramid is one position** (D-656). A leg after the first takes leg 1's number and streak, and leg 1's plan age when
 * it has no plan of its own; its session, countdown, loss gap and mood are its own, read at its own fill.
 * Anything needing the broker's day is null when the broker's clock cannot be known (`brokerWall`).
 *
 * - `entry_source` (EXEC-1 item 8, D-710): PLAN_EXECUTOR when the leg's position is one the executor's fill opened — the
 *   ledger's `position_ticket`, from the EA's FILLED answer — MANUAL when the ledger was read and holds no such position,
 *   null when it was not read or the leg holds no position ticket (a hand-typed trade): unknown is never MANUAL.
 * - `alive_tomorrow` (SURVIVE-1, D-779): «فردا معامله می‌کنم؟» as the guard answered it on the tick that first saw the
 *   leg's position — the one stamp that is **stored**, on `pyramid_legs` (0046), because live equity and stops cannot
 *   be rebuilt. Null when no row holds it: a hand-typed trade, a leg seen before 0046, a position the guard never saw.
 * - `setup_outside` (SURVIVE-1 §3, D-781): the leg's setup — its own, or leg 1's — is off the account's list. Read
 *   against the list as it stands; false while the list is off or the leg is untagged.
 */
export type EntrySource = 'PLAN_EXECUTOR' | 'MANUAL'
export type StreakMark = 'W' | 'L' | 'B'

export interface TradeStamps {
  readonly has_plan: boolean
  readonly plan_age_min: number | null
  readonly since_last_loss_min: number | null
  readonly trade_no: number | null
  readonly streak_before: readonly StreakMark[]
  readonly session: BrokerSessionId | null
  readonly minutes_to_ny_open: number | null
  readonly entry_mood: Mood | null
  readonly entry_source: EntrySource | null
  readonly alive_tomorrow: SurviveState | null
  readonly setup_outside: boolean
}

type StampCard = Pick<
  Card,
  | 'id' | 'kind' | 'account_id' | 'occurred_at' | 'mt5_broker_time' | 'mt5_ticket' | 'from_plan_card_id' | 'pyramid_id' | 'leg_index'
  | 'settles_card_id' | 'profit_minor' | 'loss_minor' | 'commission_minor' | 'swap_minor' | 'amount_minor' | 'entry_price_scaled'
  | 'stop_price_scaled' | 'volume_lots_hundredths' | 'day' | 'mt5_position_ticket' | 'setup_id'
  // HOUG-1 (D-1024): what the questions after a result read beside the stamps, from the same window — never a second read.
  | 'closed_volume_lots_hundredths' | 'symbol' | 'direction' | 'plan_adherence'
>

/** The account's setup list (null is off) and every setup's name by id — what `setup_outside` reads. */
export interface SetupLock {
  readonly allowed: readonly string[] | null
  readonly names: ReadonlyMap<string, string | null>
}

export interface StampInput {
  /** Every trade the read window holds, and any leg 1 from outside it. */
  readonly trades: readonly StampCard[]
  /** Every card that settles one of those trades, and the window's other settling cards. */
  readonly settling: readonly StampCard[]
  readonly plans: readonly Pick<Card, 'id' | 'occurred_at'>[]
  readonly moods: readonly MoodRow[]
  /** The account's stored broker offsets, in the repository's order. */
  readonly offsets: readonly Measurement[]
  /** The positions the executor's fills opened (`POSITION:<n>`); null or absent when the ledger was not read. */
  readonly executorPositions?: ReadonlySet<string> | null
  /** Each leg's frozen «فردا» by its position (`POSITION:<n>`, from `pyramid_legs`); absent is "not recorded". */
  readonly survive?: ReadonlyMap<string, SurviveState | null>
  /** Absent: no list, nothing is outside. */
  readonly setupLock?: SetupLock
}

/** Nothing to stamp from — a day read with no trade, and the tests' empty day. */
export const NO_STAMP_INPUT: StampInput = { trades: [], settling: [], plans: [], moods: [], offsets: [] }

interface Position {
  readonly first: StampCard
  readonly firstWall: BrokerWall
  readonly legs: readonly StampCard[]
}

const isFirstLeg = (card: StampCard): boolean => card.pyramid_id === null || card.leg_index === 1 || card.mt5_ticket === card.pyramid_id

function positionsOf(trades: readonly StampCard[], offsets: readonly Measurement[]): Position[] {
  const groups = new Map<string, StampCard[]>()
  for (const trade of trades) groups.set(trade.pyramid_id ?? trade.id, [...(groups.get(trade.pyramid_id ?? trade.id) ?? []), trade])
  return [...groups.values()].flatMap((legs) => {
    const byFill = [...legs].sort((a, b) => Date.parse(a.occurred_at) - Date.parse(b.occurred_at))
    // Leg 1 by the deal that opened the pyramid — a two-target plan's halves are both leg 1 (D-1241) —, else by its mark; a pyramid whose leg 1 was not read is led by its earliest fill. A group is never empty.
    const first = byFill.find((card) => card.mt5_ticket !== null && card.mt5_ticket === card.pyramid_id) ?? byFill.find(isFirstLeg) ?? byFill[0]
    return first === undefined ? [] : [{ first, firstWall: brokerWall(first, offsets), legs }]
  })
}

/** How a position ended and when its last leg closed — null while any leg is still open. */
function closeOf(position: Position, settling: readonly StampCard[]): { readonly atMs: number; readonly mark: StreakMark } | null {
  let net = 0
  let atMs = Number.NEGATIVE_INFINITY
  for (const leg of position.legs) {
    const outcome = tradeOutcome(leg, settling.filter((card) => card.settles_card_id === leg.id), undefined)
    if (outcome.state === 'open') return null
    net += outcome.net_minor
    for (const close of outcome.closes) atMs = Math.max(atMs, Date.parse(close.occurred_at))
  }
  return { atMs, mark: net > 0 ? 'W' : net < 0 ? 'L' : 'B' }
}

function sinceLastLoss(trade: StampCard, wall: BrokerWall, input: StampInput): number | null {
  if (wall.brokerDay === null) return null
  const losses = input.settling
    // A card with no loss figure is no loss — not a loss of zero.
    .filter((card) => card.account_id === trade.account_id && card.loss_minor !== null && card.loss_minor > 0)
    .map((card) => brokerWall(card, input.offsets))
    .filter((loss) => loss.brokerDay === wall.brokerDay && loss.instantMs < wall.instantMs)
  const latest = Math.max(...losses.map((loss) => loss.instantMs))
  return losses.length === 0 ? null : minutesBetween(latest, wall.instantMs)
}

function planAge(card: StampCard, at: number, plans: StampInput['plans']): number | null {
  const plan = card.from_plan_card_id === null ? undefined : plans.find((one) => one.id === card.from_plan_card_id)
  return plan === undefined ? null : minutesBetween(Date.parse(plan.occurred_at), at)
}

function entrySourceOf(leg: StampCard, positions: ReadonlySet<string> | null): EntrySource | null {
  if (positions === null || leg.mt5_position_ticket === null) return null
  return positions.has(leg.mt5_position_ticket) ? 'PLAN_EXECUTOR' : 'MANUAL'
}

function outsideOf(leg: StampCard, first: StampCard, lock: SetupLock | undefined): boolean {
  const setup = effectiveSetup(leg.setup_id, first.setup_id)
  if (lock === undefined || setup === null) return false
  return setupOutside(lock.allowed, { id: setup.id, name: lock.names.get(setup.id) ?? null })
}

export function tradeStamps(input: StampInput): ReadonlyMap<string, TradeStamps> {
  const positions = positionsOf(input.trades, input.offsets)
  const closes = new Map(positions.map((position) => [position, closeOf(position, input.settling)]))
  const stamps = new Map<string, TradeStamps>()

  for (const position of positions) {
    const { first, firstWall } = position
    const sameDay = positions
      .filter((other) => other.first.account_id === first.account_id && firstWall.brokerDay !== null && other.firstWall.brokerDay === firstWall.brokerDay)
      .sort((a, b) => a.firstWall.instantMs - b.firstWall.instantMs || a.first.id.localeCompare(b.first.id))
    const tradeNo = firstWall.brokerDay === null ? null : sameDay.indexOf(position) + 1
    const streak = sameDay
      .flatMap((other) => {
        const close = closes.get(other) ?? null
        return other === position || close === null || close.atMs >= firstWall.instantMs ? [] : [close]
      })
      .sort((a, b) => a.atMs - b.atMs)
      .map((close) => close.mark)
    const firstPlanAge = planAge(first, firstWall.instantMs, input.plans)

    for (const leg of position.legs) {
      const wall = leg === first ? firstWall : brokerWall(leg, input.offsets)
      const ownPlan = leg.from_plan_card_id !== null
      // A mood is kept under his tab's day (`day_moods.broker_day` is the tab of that date, 0038) — so it is matched on
      // the tab the trade is filed on, not the fill's broker day: a fill at his 00:10 is the broker's day before (D-655).
      const mood = moodAt(input.moods, leg.account_id, leg.day, wall.instantMs)
      stamps.set(leg.id, {
        has_plan: ownPlan || first.from_plan_card_id !== null,
        plan_age_min: ownPlan ? planAge(leg, wall.instantMs, input.plans) : firstPlanAge,
        since_last_loss_min: sinceLastLoss(leg, wall, input),
        trade_no: tradeNo,
        streak_before: streak,
        session: wall.minuteOfDay === null ? null : brokerSessionAt(wall.minuteOfDay),
        minutes_to_ny_open: wall.minuteOfDay === null ? null : minutesToNyOpen(wall.minuteOfDay),
        entry_mood: mood?.mood ?? null,
        entry_source: entrySourceOf(leg, input.executorPositions ?? null),
        alive_tomorrow: leg.mt5_position_ticket === null ? null : input.survive?.get(leg.mt5_position_ticket) ?? null,
        setup_outside: outsideOf(leg, first, input.setupLock),
      })
    }
  }
  return stamps
}

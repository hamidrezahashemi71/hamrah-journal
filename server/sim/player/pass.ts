import { brokerStampIso, measurementOf } from '../../../shared/broker-clock.ts'
import { brokerDayOfUnix } from '../../../shared/broker-day.ts'
import { clockBasis, placeBy } from '../../../shared/clock-history.ts'
import type { Account } from '../../../shared/schemas/account.ts'
import { dayHits } from '../../../shared/sim/player/hits.ts'
import type { PlayerState } from '../../../shared/sim/player/protocol.ts'
import { M1_SECONDS } from '../../../shared/sp2l/bars.ts'
import { nowIsoWithOffset } from '../../../shared/time.ts'
import type { Db } from '../../db/connection.ts'
import { createBreakoutPass } from '../../breakouts/pass.ts'
import { createOutcomePass } from '../../breakouts/outcome-pass.ts'
import { recordMeasuredClock } from '../../http/record-clock.ts'
import type { CalendarSource } from '../../live/calendar-source.ts'
import { getAccount } from '../../repository/accounts.ts'
import { listOffsetsFor } from '../../repository/broker-clock-offsets.ts'
import { getInstrument } from '../../repository/instruments.ts'
import { listOrderTicketsOf, listPlaysOfDay } from '../../repository/mechanical-plays.ts'
import { listOpenPlans } from '../../repository/open-plans.ts'
import { insertBrokerClosure } from '../../repository/plan-closures.ts'
import { twinOf } from '../../repository/sim-players.ts'
import type { Watched } from '../../signals/pass.ts'
import { readWindow } from '../../signals/read.ts'
import type { OhlcBarsSource } from '../../terminal/bars-source.ts'
import { playHit } from './hit.ts'
import { recordTwin } from './record.ts'
import type { PlayerReplay } from './replay.ts'
import { copyDefinition } from './twin.ts'

/**
 * **The mechanical player's pass** (SIM-4, D-882) — one more on the SIM journal's loop, mounted only by the simulator
 * (`boot.ts`), for the account the guard watches: his SIM account, whose twin it plays. Each look:
 *
 * 1. **Plans lost to a restarted replay** — a fresh book holds none of an earlier start's orders (SIM-P1's numbering):
 *    each still-open twin plan holding one is closed CANCELED at the fresh start; a fill is never invented.
 * 2. **Each broker day from the book's cursor to the last bar closed at T**: the day's hits (`dayHits` — SIG-A's
 *    detector and the 09:30 proposal), and for each not yet decided, in the order they became known, the book stepped
 *    to its key bar and the hit played at its own minute (`playHit`). Then the book stepped to the day's last bar read.
 *    **Off still steps, and records each hit OFF**: so a switch-on never back-fills, and the book follows the clock.
 * 3. **The twin's cards** — the day sync's engine over the player's deals (`recordTwin`).
 * 4. **BRK-1's snapshots and BRK-2's stamps on the twin's cards** — the two passes as they run on his, ticked here with
 *    the twin's own login: its cards are a twin's, its clock the player's book's, measured by its own deals.
 *
 * The book moves only when this pass steps it (SIM-P2), and every decision reads its own minute: the same day played
 * twice — at any speed, looked at at any cadence — gives the same plays, the same cards and the same results.
 * Never an alert, a toast, Telegram or an executor file: `player-only.test.ts` holds what this folder may reach.
 */
export interface PlayerPassDeps {
  readonly db: Db
  readonly replay: PlayerReplay
  readonly bars: OhlcBarsSource
  readonly calendar: CalendarSource
  readonly hostNowMs: () => number
  readonly newId: () => string
  readonly report?: (cause: unknown) => void
}

export interface PlayerPass {
  tick(now: Date, watched: Watched | null): void
  look(now: Date, watched: Watched | null): Promise<void>
  /** When this run last wrote anything of the twin's: the day view re-reads when it moves (S4). */
  changedAt(): string | null
}

const DAY = 86_400
const dayOf = (time: number): number => time - (time % DAY)
const minuteOf = (time: number): number => time - (time % M1_SECONDS)

export function createPlayerPass(deps: PlayerPassDeps): PlayerPass {
  const { db, replay } = deps
  const report = deps.report ?? console.error
  const breakouts = createBreakoutPass({ db, bars: deps.bars, calendar: deps.calendar, hostNowMs: deps.hostNowMs, report })
  const outcomes = createOutcomePass({ db, bars: deps.bars, hostNowMs: deps.hostNowMs, report })
  const said = new Set<string>()
  let changed: string | null = null
  let busy = false
  const sayOnce = (key: string, message: string): void => {
    if (said.has(key)) return
    said.add(key)
    report(new Error(`[player] ${message}`))
  }

  function closeLost(twin: Account, state: PlayerState, now: Date): void {
    const basis = clockBasis(listOffsetsFor(db, twin.id, state.account), null)
    if (basis === null) return
    const at = nowIsoWithOffset(now)
    for (const plan of listOpenPlans(db, twin.id)) {
      const ticket = Number(plan.mt5_ticket?.replace(/^ORDER:/, '') ?? Number.NaN)
      if (!(ticket < state.first_ticket)) continue
      insertBrokerClosure(db, { id: deps.newId(), card_id: plan.id, order_ticket: `ORDER:${String(ticket)}`, order_state: 'CANCELED',
        broker_time: brokerStampIso(state.started), closed_at: placeBy(basis, state.started).instant, created_at: at }, { by: 'system' })
      changed = at
    }
  }

  /** Steps the book through every closed bar, playing each undecided hit at its own minute. False: stopped, try again. */
  async function play(now: Date, his: Account, twin: Account, on: boolean, state: PlayerState): Promise<boolean> {
    const through = minuteOf(state.t) - M1_SECONDS
    if (through <= state.cursor) return true
    copyDefinition(db, twin.id, state.symbol, his.id, nowIsoWithOffset(now))
    const instrument = getInstrument(db, twin.id, state.symbol)
    if (instrument === null) { sayOnce(`define:${state.symbol}`, `his SIM account defines no ${state.symbol}: the player waits for it`); return false }
    let cursor = state.cursor
    for (let day = dayOf(cursor + M1_SECONDS); day <= through; day += DAY) {
      const readTo = Math.min(through + M1_SECONDS, day + DAY - M1_SECONDS)
      const read = await readWindow(deps.bars, state.symbol, instrument.price_scale, day, readTo)
      if (!read.ok) { sayOnce(`read:${String(day)}`, `the replay's bars of ${brokerDayOfUnix(day)} were not read: the player waits`); return false }
      const { label, hits } = dayHits(read.bars, day, Math.min(through + M1_SECONDS, day + DAY))
      const decided = new Set(listPlaysOfDay(db, twin.id, brokerDayOfUnix(day)).map((one) => `${String(one.signal_time)}|${one.side}`))
      for (const hit of hits.filter((one) => one.key_time >= cursor && !decided.has(`${String(one.signal_time)}|${one.side}`))) {
        const stepped = await replay.step(hit.key_time)
        cursor = stepped.cursor
        const context = { db, replay, his, twin, on, symbol: state.symbol, login: state.account, instrument, label, open: stepped.open, now, newId: deps.newId, report }
        if (!(await playHit(context, hit))) return false
        changed = nowIsoWithOffset(now)
      }
      cursor = (await replay.step(Math.min(through, day + DAY - M1_SECONDS))).cursor
    }
    return true
  }

  async function look(now: Date, watched: Watched | null): Promise<void> {
    if (watched === null) return
    const his = getAccount(db, watched.accountId)
    const player = his === null ? null : twinOf(db, his.id)
    const twin = player === null ? null : getAccount(db, player.account_id)
    if (his === null || player === null || twin === null) return
    const state = await replay.state()
    if (twin.mt5_account_number !== state.account) { sayOnce(`login:${String(state.account)}`, `the replay's player is ${String(state.account)}, the twin ${String(twin.mt5_account_number)}`); return }
    closeLost(twin, state, now)
    const from = state.cursor + M1_SECONDS
    if (await play(now, his, twin, player.is_on, state)) {
      const deals = await replay.deals(dayOf(from) - DAY, minuteOf(state.t) + DAY)
      recordMeasuredClock(db, twin, deals, now)
      if (measurementOf(deals.clock) !== null || listOffsetsFor(db, twin.id, state.account).length > 0) {
        if (recordTwin({ db, twin, deals, own: listOrderTicketsOf(db, twin.id), from, to: minuteOf(state.t), now, newId: deps.newId, report }) > 0) changed = nowIsoWithOffset(now)
      }
    }
    const twinWatch = { accountId: twin.id, login: state.account }
    await breakouts.look(now, twinWatch)
    await outcomes.look(now, twinWatch)
  }

  return {
    tick(now, watched) {
      if (busy) return
      busy = true
      void look(now, watched)
        .catch((cause: unknown) => { report(cause) })
        .finally(() => { busy = false })
    },
    look,
    changedAt: () => [changed, breakouts.changedAt(), outcomes.changedAt()].filter((one): one is string => one !== null).sort().at(-1) ?? null,
  }
}

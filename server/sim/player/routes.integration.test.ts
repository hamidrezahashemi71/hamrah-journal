import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { DEFINITIONS_BEFORE_0027, definitionBefore0027 } from '../../../shared/definitions-before-0027.ts'
import { PlayerViewSchema, SIM_PLAYER_API } from '../../../shared/sim/player/api.ts'
import { PlayerStateSchema, SIM_PLAYER_PATH } from '../../../shared/sim/player/protocol.ts'
import { createAccount, getAccount } from '../../repository/accounts.ts'
import { defineInstrument } from '../../repository/define-instrument.ts'
import { setRiskFrame } from '../../repository/instrument-frames.ts'
import { getInstrument } from '../../repository/instruments.ts'
import { addSimPlayer, PlayerRefused, turnPlayer, twinOf } from '../../repository/sim-players.ts'
import { brokerUnix, writeBarDay, type BarDay, type BarRow } from '../../test-support/bar-day.ts'
import { makeAccount } from '../../test-support/fixtures.ts'
import { startTestReplay, type TestReplay } from '../../test-support/replay.ts'
import { makeTempDb, type TempDb } from '../../test-support/temp-db.ts'
import { createPlayerReplay } from './replay.ts'
import { playerRoutes } from './routes.ts'
import { copyDefinition, ensureTwin } from './twin.ts'

/**
 * **The switch** (SIM-4, the brief's item 5) — the simulator's route alone; his journal has no such path
 * (`sim-start.integration.test.ts`), and the repository refuses outside the simulator. The first switch-on makes the
 * twin, opening at his balance, bound to the player's login, and steps its book to the clock with no decision.
 */
const at = (hhmm: string): number => brokerUnix(`2026-10-21T${hhmm}:00`)
const ROWS: BarRow[] = Array.from({ length: 30 }, (_unused, index): BarRow => ({ time: at('10:00') + index * 60, open: 402_000, high: 402_050, low: 401_950, close: 402_000, spread: 16 }))

let day: BarDay
let replay: TestReplay
let temp: TempDb
let his: string
let other: string
beforeAll(async () => {
  day = writeBarDay(ROWS, '2026-10-21')
  replay = await startTestReplay({ config: day.config })
  temp = makeTempDb('none')
  his = createAccount(temp.db, makeAccount({ name: 'Sim', account_type: 'SIM', mt5_account_number: 10_000_001, initial_balance_minor: 1_234_500, risk_pct_max_bp: null })).id
  other = createAccount(temp.db, makeAccount({ name: 'Prop', account_type: 'PROP', mt5_account_number: null })).id
})
afterAll(async () => { temp.cleanup(); await replay.close(); day.remove() })

const app = () => playerRoutes({ db: temp.db, replay: createPlayerReplay(replay.url), now: () => new Date(), newId: () => crypto.randomUUID() })
const send = (on: boolean, account = his) => app().request('/', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ account_id: account, day: '2026-10-21', on }) })

describe(`POST ${SIM_PLAYER_API}`, () => {
  it('switched on the first time, makes his twin — his balance, the player\'s login — and steps its book to the clock, deciding nothing', async () => {
    await replay.setClock(at('10:20'))
    const answer = await send(true)
    expect(answer.status).toBe(200)
    const view = PlayerViewSchema.parse(await answer.json())
    expect(view).toMatchObject({ on: true, no_risk_pct: true, day: { trades: 0, closed: 0, net_minor: 0, r_hundredths: null } })
    const twin = getAccount(temp.db, view.twin_id ?? '')
    expect(twin).toMatchObject({ account_type: 'SIM', mt5_account_number: 10_500_001, initial_balance_minor: 1_234_500, risk_pct_max_bp: null })
    expect(twin?.name).toBe('مکانیکی · Sim') // FARSI_COPY_REVIEW §106 Q3: Farsi, his part in whatever script it has
    const state = PlayerStateSchema.parse(await (await fetch(`${replay.url}${SIM_PLAYER_PATH}`)).json())
    expect(state.cursor).toBe(at('10:19')) // the bars before the switch are the player's past: no hit of them is decided
  })

  it('switched off, and on again, by the same twin', async () => {
    const twin = twinOf(temp.db, his)?.account_id
    expect(PlayerViewSchema.parse(await (await send(false)).json())).toMatchObject({ on: false, twin_id: twin })
    expect(PlayerViewSchema.parse(await (await send(true)).json())).toMatchObject({ on: true, twin_id: twin })
  })

  it('refuses an account that is not his SIM account — another type, or the twin itself', async () => {
    expect((await send(true, other)).status).toBe(400)
    expect((await send(true, twinOf(temp.db, his)?.account_id)).status).toBe(400)
  })

  it('refuses by name a second twin while another holds the player\'s login — and deletes nothing to make room', async () => {
    const second = createAccount(temp.db, makeAccount({ name: 'Sim 2', account_type: 'SIM', mt5_account_number: null })).id
    const answer = await send(true, second)
    expect(answer.status).toBe(400)
    expect(await answer.json()).toMatchObject({ refused: 'login-held' })
    expect([twinOf(temp.db, second), getAccount(temp.db, twinOf(temp.db, his)?.account_id ?? '')?.mt5_account_number]).toEqual([null, 10_500_001])
  })

  it('makes a twin off, so no look can decide a passed hit before its book is stepped (data-integrity-reviewer)', () => {
    const third = createAccount(temp.db, makeAccount({ name: 'Sim 3', account_type: 'SIM', mt5_account_number: null })).id
    const account = getAccount(temp.db, third)
    if (account === null) throw new Error('no account')
    expect(ensureTwin({ db: temp.db, his: account, playerLogin: 10_900_001, now: new Date(), newId: () => crypto.randomUUID() }).is_on).toBe(false)
  })
})

/** RISK-FRAME-1 (0094, trap 4): the twin copies his definitions, never his frame — as its account takes none of his limits. */
describe('his risk frame stays his', () => {
  it('is copied onto the twin with no frame — at its making, and with a symbol he defined after', () => {
    const at = '2026-10-21T10:00:00+03:30'
    const sim = createAccount(temp.db, makeAccount({ name: 'Sim 4', account_type: 'SIM', mt5_account_number: null }))
    defineInstrument(temp.db, definitionBefore0027(sim.id, DEFINITIONS_BEFORE_0027[0], at))
    setRiskFrame(temp.db, sim.id, 'XAUUSD', { risk_per_trade_bp: 50, day_loss_max_bp: 100 })

    const twin = ensureTwin({ db: temp.db, his: sim, playerLogin: 10_950_001, now: new Date(), newId: () => crypto.randomUUID() }).account_id
    expect(getInstrument(temp.db, twin, 'XAUUSD')).toMatchObject({ price_scale: 100, value_per_unit_minor: 10_000, risk_per_trade_bp: null, day_loss_max_bp: null })

    defineInstrument(temp.db, definitionBefore0027(sim.id, DEFINITIONS_BEFORE_0027[1], at))
    setRiskFrame(temp.db, sim.id, 'US30', { risk_per_trade_bp: 25, day_loss_max_bp: null })
    expect(copyDefinition(temp.db, twin, 'US30', sim.id, at)).toBe(true)
    expect(getInstrument(temp.db, twin, 'US30')).toMatchObject({ price_scale: 10, risk_per_trade_bp: null, day_loss_max_bp: null })

    expect([getInstrument(temp.db, sim.id, 'XAUUSD'), getInstrument(temp.db, sim.id, 'US30')]).toMatchObject([
      { risk_per_trade_bp: 50, day_loss_max_bp: 100 }, { risk_per_trade_bp: 25, day_loss_max_bp: null },
    ])
  })
})

describe('his journal refuses the player entirely (the brief)', () => {
  it('no twin is made and no switch moves outside the simulator', () => {
    const twin = twinOf(temp.db, his)?.account_id ?? ''
    expect(() => turnPlayer(temp.db, 'WORK', twin, false, new Date().toISOString())).toThrow(PlayerRefused)
    const at2 = new Date().toISOString()
    expect(() => { addSimPlayer(temp.db, 'WORK', { account_id: other, of_account_id: his, is_on: true, switched_at: at2, created_at: at2 }) }).toThrow(PlayerRefused)
  })
})

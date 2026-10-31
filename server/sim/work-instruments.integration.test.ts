import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { DealsSnapshot } from '../../shared/schemas/deal.ts'
import type { BrokerSpec } from '../../shared/schemas/instrument-spec.ts'
import type { Instrument } from '../../shared/schemas/instrument.ts'
import type { WorkCopyOutcome } from '../../shared/sim/work-instruments.ts'
import { checklistRoutes, type ChecklistAnswer } from '../http/terminal-checklist.ts'
import { createAccount } from '../repository/accounts.ts'
import { definitionRow } from '../repository/define-instrument.ts'
import { listInstruments } from '../repository/instruments.ts'
import { DEALS } from '../test-support/deals-snapshot.ts'
import { makeAccount } from '../test-support/fixtures.ts'
import { FIXTURE_ACCOUNT_ID } from '../test-support/instrument-row.ts'
import { SNAPSHOT } from '../test-support/terminal-snapshot.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import type { TerminalSource } from '../terminal/connector.ts'
import { createInstrumentAuto, type InstrumentAuto } from '../terminal/instrument-auto.ts'
import { workInstrumentRoutes } from './work-instruments.ts'

/**
 * **The simulator's journal takes his journal's trade-proved gold** (UX-7 item 9, D-841, D-842): his row of XAUUSD on
 * Alpari, proved by 53196379's trade, posted at the start; the replay reads gold at two digits and a 100-oz contract,
 * as `sim.json`'s default does. Written once, onto the practice account bound to the replay's login, with HIS fill as
 * the evidence and the replay's reading in the `spec_` columns — and refused when the digits or the contract differ.
 * Red-proof, against this file alone: the row written without his fill (an MT5 row, nothing proving it) — the first
 * case and the «از ژورنال کار» case red.
 */
const SIM_LOGIN = 10_000_001
const NOW = new Date('2026-10-31T10:25:00+03:30')
const SIM_SPEC: BrokerSpec = {
  symbol: 'XAUUSD', price_scale: 100, value_per_unit_minor: 10_000, contract_value_per_unit_minor: 10_000, lot_step: 1, min_lot: 1, max_lot: 10_000,
  currency_profit: 'USD', account_currency: 'USD', account_login: SIM_LOGIN, server: 'SIM-Server', tick_value_symmetric: true,
}
const HIS_SPEC: BrokerSpec = { ...SIM_SPEC, value_per_unit_minor: 1_000, account_login: 53_196_379, server: 'Alpari-MT5-Demo' }
const HIS_FILL = { login: 53_196_379, ticket: 'POSITION:385735537', open_price_scaled: 414_674, close_price_scaled: 415_200, volume_lots_hundredths: 1, profit_minor: 526 }
const HIS_GOLD: Instrument = definitionRow(FIXTURE_ACCOUNT_ID, 'XAUUSD', { price_scale: 100, value_per_unit_minor: 10_000, lot_step: 1, min_lot: 1 }, HIS_FILL, HIS_SPEC, '2026-10-30T13:05:00+03:30')
const HISTORY: DealsSnapshot = { ...DEALS, account: { ...DEALS.account, number: SIM_LOGIN, server: 'SIM-Server' }, deals: [] }

let temp: TempDb
let auto: InstrumentAuto
let practiceId: string
const terminal: TerminalSource = {
  url: 'http://127.0.0.1:1',
  read: () => Promise.resolve({ state: 'present', snapshot: { ...SNAPSHOT, account: { ...SNAPSHOT.account, number: SIM_LOGIN, server: 'SIM-Server' } } }),
  readSpecification: () => Promise.resolve({ state: 'present', spec: SIM_SPEC }),
  readDeals: () => Promise.resolve({ state: 'present', snapshot: HISTORY }),
  readHistory: () => Promise.resolve({ state: 'present', snapshot: HISTORY }),
}

beforeEach(() => {
  temp = makeTempDb('none')
  auto = createInstrumentAuto({ db: temp.db, terminal })
  practiceId = createAccount(temp.db, makeAccount({ name: 'Sim 10000001', account_type: 'SIM', mt5_account_number: SIM_LOGIN, opened_on: '2026-10-31' })).id
})
afterEach(() => {
  temp.cleanup()
})

const post = async (sources: readonly Instrument[]): Promise<WorkCopyOutcome> => {
  const response = await workInstrumentRoutes({ db: temp.db, terminal, auto, now: () => NOW })
    .request('/', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ symbol: 'XAUUSD', sources }) })
  expect(response.status).toBe(200)
  return response.json() as Promise<WorkCopyOutcome>
}
const checklist = async (instance: 'WORK' | 'SIM'): Promise<ChecklistAnswer> =>
  (await checklistRoutes({ db: temp.db, terminal, auto, files: { read: () => null }, now: () => NOW, instance }).request('/')).json() as Promise<ChecklistAnswer>

describe('his trade-proved gold, at the simulator’s start', () => {
  it('is written once onto the practice account: his fill as the evidence, the replay’s reading as the spec', async () => {
    expect(await post([HIS_GOLD])).toEqual({ outcome: 'copied', from_login: 53_196_379, ticket: 'POSITION:385735537' })
    expect(listInstruments(temp.db, practiceId)).toEqual([{
      ...HIS_GOLD, account_id: practiceId, value_source: 'MANUAL', confirmed_login: null,
      spec_server: 'SIM-Server', spec_login: SIM_LOGIN, spec_contract_value_per_unit_minor: 10_000, spec_tick_value_per_unit_minor: 10_000,
      max_lot: 10_000, spec_read_at: '2026-10-31T10:25:00+03:30', created_at: '2026-10-31T10:25:00+03:30', updated_at: '2026-10-31T10:25:00+03:30',
    }])
  })

  it('is never written over a definition the practice account holds', async () => {
    await post([HIS_GOLD])
    const standing = JSON.stringify(listInstruments(temp.db, practiceId))
    expect(await post([{ ...HIS_GOLD, updated_at: '2026-10-31T09:00:00+03:30' }])).toEqual({ outcome: 'held' })
    expect(JSON.stringify(listInstruments(temp.db, practiceId))).toBe(standing)
  })

  it('is refused when its digits differ, or its contract size — nothing written, and the checklist says why', async () => {
    expect(await post([{ ...HIS_GOLD, price_scale: 1_000 }])).toEqual({ outcome: 'refused', reason: 'digits', from_login: 53_196_379 })
    expect(await post([{ ...HIS_GOLD, spec_contract_value_per_unit_minor: 100_000 }])).toEqual({ outcome: 'refused', reason: 'contract', from_login: 53_196_379 })
    expect(listInstruments(temp.db, practiceId)).toEqual([])
    expect((await checklist('SIM')).auto.refused).toEqual([{ symbol: 'XAUUSD', from_login: 53_196_379, reason: 'contract', source: 'work' }])
  })

  it('takes nothing that a fill did not prove, and nothing when his journal has none', async () => {
    expect(await post([])).toEqual({ outcome: 'none' })
    expect(listInstruments(temp.db, practiceId)).toEqual([])
  })
})

describe('«از ژورنال کار»', () => {
  it('is said of a row proved on a login no account of the simulator’s journal holds — and never in his journal', async () => {
    await post([HIS_GOLD])
    expect((await checklist('SIM')).work_copies).toEqual(['XAUUSD'])
    expect((await checklist('WORK')).work_copies).toEqual([])
  })
})

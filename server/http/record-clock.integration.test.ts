import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { createAccount } from '../repository/accounts.ts'
import { listOffsets } from '../repository/broker-clock-offsets.ts'
import { getDayWatch } from '../repository/day-watch.ts'
import { DEALS } from '../test-support/deals-snapshot.ts'
import { makeAccount } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { recordMeasuredClock } from './record-clock.ts'

/**
 * **A measured clock, and the day's count of such readings beside it** (23B-3; WATCH-1, D-955 and D-956).
 *
 * Red-proofs, each a mutation of `record-clock.ts` run against this file alone, each red: the count not in its own try
 * (a failed count fails the read it rode on); the simulator's account counted.
 */
const LOGIN = DEALS.account.number
const NOW = new Date('2026-10-06T18:00:00+03:30')
const BROKER_DAY = '2026-10-06'

let temp: TempDb
beforeEach(() => { temp = makeTempDb() })
afterEach(() => {
  vi.restoreAllMocks()
  temp.cleanup()
})

describe('the count beside the measurement', () => {
  it('each measuring read counts once on the measurement’s own broker day — a repeat of the offset too', () => {
    const account = createAccount(temp.db, makeAccount({ mt5_account_number: LOGIN }))
    recordMeasuredClock(temp.db, account, DEALS, NOW)
    recordMeasuredClock(temp.db, account, DEALS, NOW)
    expect(listOffsets(temp.db, account.id)).toHaveLength(1)
    expect(getDayWatch(temp.db, account.id, BROKER_DAY)).toMatchObject({ clock_reads: 2, first_read_time: null })
  })

  it('a count that cannot be kept is said, and never costs the measurement or the read it rode on', () => {
    const said = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const account = createAccount(temp.db, makeAccount({ mt5_account_number: LOGIN }))
    temp.db.prepare('DROP TABLE day_watch').run()
    expect(() => { recordMeasuredClock(temp.db, account, DEALS, NOW) }).not.toThrow()
    expect(listOffsets(temp.db, account.id)).toHaveLength(1)
    expect(said.mock.calls.map(([cause]) => (cause as Error).message)).toEqual([`[clock] the day's clock reading was not counted: ${account.id}|${BROKER_DAY}`])
  })

  it('a simulator account is not counted — SIG-A’s pass never watches one', () => {
    const account = createAccount(temp.db, makeAccount({ mt5_account_number: LOGIN, account_type: 'SIM' }))
    recordMeasuredClock(temp.db, account, DEALS, NOW)
    expect(listOffsets(temp.db, account.id)).toHaveLength(1)
    expect(getDayWatch(temp.db, account.id, BROKER_DAY)).toBeNull()
  })
})

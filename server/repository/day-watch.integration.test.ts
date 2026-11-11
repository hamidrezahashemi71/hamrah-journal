import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { brokerMidnight } from '../../shared/broker-day.ts'
import { makeAccount } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createAccount, deleteAccount } from './accounts.ts'
import { countClockRead, firstWatchedDay, getDayWatch, listAllDayWatches, listDayWatches, noteDetectorMinute, noteRead, putBackDayWatch } from './day-watch.ts'

/**
 * **`day_watch`'s three writers** (WATCH-1, D-955) — the row a day's first write makes, and what each later one may move.
 *
 * Red-proofs, each a mutation of `day-watch.ts` run against this file alone, each red: the detector's `WHERE` dropped (a
 * repeated minute counted twice); `<` made `<=` (the same minute again after a restart counted); the guard read as
 * "different" (`<>`: an earlier minute — the clock stepping back — counted); the first read set to the latest
 * (`excluded.first_read_time` alone); the first watched day taken from a clock-only row.
 */
const DAY = '2026-11-11'
const at = (minute: number, day = DAY): number => brokerMidnight(day) + minute * 60

let temp: TempDb
let accountId: string

beforeEach(() => {
  temp = makeTempDb()
  accountId = createAccount(temp.db, makeAccount({ name: 'Alpari 25K', mt5_account_number: 53_238_766 })).id
})

afterEach(() => {
  temp.cleanup()
})

describe('the reads', () => {
  it('the first read only moves earlier, the last only later — a repeat changes nothing', () => {
    noteRead(temp.db, { account_id: accountId, time: at(600) })
    noteRead(temp.db, { account_id: accountId, time: at(570) })
    noteRead(temp.db, { account_id: accountId, time: at(700) })
    noteRead(temp.db, { account_id: accountId, time: at(650) })
    noteRead(temp.db, { account_id: accountId, time: at(700) })
    expect(getDayWatch(temp.db, accountId, DAY)).toEqual({
      account_id: accountId, broker_day: DAY, first_read_time: at(570), last_read_time: at(700), clock_reads: 0, detector_minutes: 0, last_detector_time: null,
    })
  })

  it('files a minute under its own broker day', () => {
    noteRead(temp.db, { account_id: accountId, time: at(570, '2026-11-12') })
    expect(getDayWatch(temp.db, accountId, DAY)).toBeNull()
    expect(getDayWatch(temp.db, accountId, '2026-11-12')?.first_read_time).toBe(at(570, '2026-11-12'))
  })

  it('refuses a time that is not a whole minute, before any SQL', () => {
    expect(() => { noteRead(temp.db, { account_id: accountId, time: at(600) + 1 }) }).toThrow(/whole broker minute/)
    expect(listAllDayWatches(temp.db)).toEqual([])
  })
})

describe('the detector minutes', () => {
  it('counts each minute once — a repeat after a restart, or the clock stepping back, counts nothing', () => {
    expect(noteDetectorMinute(temp.db, { account_id: accountId, time: at(632) })).toBe(true)
    expect(noteDetectorMinute(temp.db, { account_id: accountId, time: at(633) })).toBe(true)
    expect(noteDetectorMinute(temp.db, { account_id: accountId, time: at(633) })).toBe(false) // the same minute again
    expect(noteDetectorMinute(temp.db, { account_id: accountId, time: at(632) })).toBe(false) // an earlier minute
    expect(getDayWatch(temp.db, accountId, DAY)).toMatchObject({ detector_minutes: 2, last_detector_time: at(633) })
  })

  it('a detector read is a read: it moves the first and last read with it', () => {
    noteRead(temp.db, { account_id: accountId, time: at(570) })
    noteDetectorMinute(temp.db, { account_id: accountId, time: at(640) })
    expect(getDayWatch(temp.db, accountId, DAY)).toMatchObject({ first_read_time: at(570), last_read_time: at(640), detector_minutes: 1 })
    expect(noteDetectorMinute(temp.db, { account_id: accountId, time: at(641) })).toBe(true)
    expect(getDayWatch(temp.db, accountId, DAY)).toMatchObject({ last_read_time: at(641), last_detector_time: at(641) })
  })

  it('a whole window is 282', () => {
    for (let minute = 632; minute <= 913; minute += 1) noteDetectorMinute(temp.db, { account_id: accountId, time: at(minute) })
    expect(getDayWatch(temp.db, accountId, DAY)?.detector_minutes).toBe(282)
  })
})

describe('the clock readings and the first watched day', () => {
  it('counts every measured read, on a row of its own if the day has none', () => {
    countClockRead(temp.db, accountId, DAY)
    countClockRead(temp.db, accountId, DAY)
    expect(getDayWatch(temp.db, accountId, DAY)).toMatchObject({ clock_reads: 2, first_read_time: null, last_read_time: null })
    noteRead(temp.db, { account_id: accountId, time: at(570) })
    expect(getDayWatch(temp.db, accountId, DAY)).toMatchObject({ clock_reads: 2, first_read_time: at(570) })
  })

  it('the first watched day is the first with a look — a clock reading alone does not start it', () => {
    expect(firstWatchedDay(temp.db, accountId)).toBeNull()
    countClockRead(temp.db, accountId, '2026-11-10')
    expect(firstWatchedDay(temp.db, accountId)).toBeNull()
    noteRead(temp.db, { account_id: accountId, time: at(600, '2026-11-12') })
    noteRead(temp.db, { account_id: accountId, time: at(600) })
    expect(firstWatchedDay(temp.db, accountId)).toBe(DAY)
    expect(listDayWatches(temp.db, accountId, DAY, '2026-11-12').map((row) => row.broker_day)).toEqual([DAY, '2026-11-12'])
  })
})

describe('a restore, and the account', () => {
  it('a row put back reads as it was', () => {
    noteDetectorMinute(temp.db, { account_id: accountId, time: at(700) })
    countClockRead(temp.db, accountId, DAY)
    const [row] = listAllDayWatches(temp.db)
    temp.db.prepare('DELETE FROM day_watch').run()
    if (row === undefined) throw new Error('no row')
    putBackDayWatch(temp.db, row)
    expect(listAllDayWatches(temp.db)).toEqual([row])
  })

  it('goes with its account', () => {
    noteRead(temp.db, { account_id: accountId, time: at(600) })
    expect(deleteAccount(temp.db, temp.mediaRoot, accountId)).not.toBeNull()
    expect(listAllDayWatches(temp.db)).toEqual([])
  })
})

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { brokerMidnight } from '../../shared/broker-day.ts'
import type { DayWatchView } from '../../shared/watch/view.ts'
import { createAccount, getAccount } from '../repository/accounts.ts'
import { createCard } from '../repository/cards.ts'
import { addContextProposal } from '../repository/context-proposals.ts'
import { countClockRead, noteDetectorMinute, noteRead } from '../repository/day-watch.ts'
import { INSTANT, makeAccount, makeTradeCard, testId } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createApp } from './app.ts'
import { readDayExport } from './day-export.ts'

/**
 * **The day read and day.md carry the day's watch** (WATCH-1, D-955) — the view `shared/watch/view.ts` judges, read on
 * every request and stored only as the row; a tab's day is the row's broker day (D-631). And a day not over with no read
 * says nothing on either (`data-integrity-reviewer`, D-956): the daytime chat's pack carries day.md.
 *
 * Red-proof, against this file alone: the day route judging with a hard-coded far-future "today" instead of `now()` —
 * "today, before its first read" went red.
 */
const DAY = '2026-11-11' // a Wednesday
const TODAY = '2026-11-13' // his clock in these reads: a Friday afternoon
let now = new Date(`${TODAY}T15:00:00+03:30`)
const at = (minute: number, day = DAY): number => brokerMidnight(day) + minute * 60

let temp: TempDb
let accountId: string
beforeEach(() => {
  now = new Date(`${TODAY}T15:00:00+03:30`)
  temp = makeTempDb()
  accountId = createAccount(temp.db, makeAccount({ mt5_account_number: 53_238_766 })).id
})
afterEach(() => { temp.cleanup() })

const app = () => createApp({ db: temp.db, mediaRoot: temp.mediaRoot, dataRoot: temp.dataRoot, backupsRoot: temp.backupsRoot, now: () => now })
const watchOf = async (day: string): Promise<DayWatchView | null> => ((await (await app().request(`/api/accounts/${accountId}/days/${day}`)).json()) as { watch: DayWatchView | null }).watch

describe('the day read', () => {
  it('null for an account the pass has never watched — a clock reading alone does not start the history', async () => {
    countClockRead(temp.db, accountId, DAY)
    expect(await watchOf(DAY)).toBeNull()
  })

  it('the day judged: its reads, its detector minutes, its proposal, its clock readings', async () => {
    noteRead(temp.db, { account_id: accountId, time: at(570) })
    for (let minute = 632; minute <= 700; minute += 1) noteDetectorMinute(temp.db, { account_id: accountId, time: at(minute) })
    countClockRead(temp.db, accountId, DAY)
    addContextProposal(temp.db, { id: testId('proposal'), account_id: accountId, broker_day: DAY, symbol: 'XAUUSD', label: 'RANGE', ratio_bp: 1200, move_atr_hundredths: 150, m5_bars: 101, computed_at: INSTANT })
    expect(await watchOf(DAY)).toEqual({ state: 'PARTIAL', from: '09:30', to: '11:40', detector_minutes: 69, detector_of: 282, proposal: true, clock_reads: 1 })
  })

  it('a market day after the first watched one with no row says «نبود»; a weekend and a day before say nothing', async () => {
    noteRead(temp.db, { account_id: accountId, time: at(570) })
    expect(await watchOf('2026-11-12')).toMatchObject({ state: 'NONE', from: null, to: null })
    expect(await watchOf('2026-11-14')).toEqual({ state: 'OPEN' })
    expect(await watchOf('2026-11-06')).toEqual({ state: 'OPEN' })
  })
})

describe('day.md', () => {
  it('reads the same view the screen does', () => {
    noteRead(temp.db, { account_id: accountId, time: at(570) })
    createCard(temp.db, makeTradeCard(accountId, { id: testId('trade'), day: '2026-11-12' }), { by: 'owner' })
    const account = getAccount(temp.db, accountId)
    if (account === null) throw new Error('the account is there')
    const read = readDayExport({ db: temp.db, today: () => TODAY }, account, '2026-11-12')
    expect(read?.markdown.watch).toMatchObject({ state: 'NONE' })
  })
})

describe('today, before its first read', () => {
  it('says nothing on the screen and nothing in day.md — the day after, the same day is «نبود»', async () => {
    noteRead(temp.db, { account_id: accountId, time: at(570) })
    createCard(temp.db, makeTradeCard(accountId, { id: testId('trade'), day: TODAY }), { by: 'owner' })
    const account = getAccount(temp.db, accountId)
    if (account === null) throw new Error('the account is there')
    expect(await watchOf(TODAY)).toEqual({ state: 'OPEN' })
    expect(readDayExport({ db: temp.db, today: () => TODAY }, account, TODAY)?.markdown.watch).toEqual({ state: 'OPEN' })
    now = new Date('2026-11-16T09:00:00+03:30') // Monday
    expect(await watchOf(TODAY)).toMatchObject({ state: 'NONE' })
  })
})

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { Challenge } from '../../shared/routine/challenge.ts'
import type { Account } from '../../shared/schemas/account.ts'
import { createCard, updateCard } from '../repository/cards.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { confirmPrepOnce, finishOnce, linkNoTradeOnce } from '../repository/day-routines.ts'
import { getGuardSettings, saveGuardSettings } from '../repository/guard-settings.ts'
import { createSetup } from '../repository/setups.ts'
import { INSTANT, makeCard, testId } from '../test-support/fixtures.ts'
import { D1, D2, D3, seedStatsJournal } from '../test-support/stats-journal.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { statsRoutes } from '../http/stats-routes.ts'
import { readChallenge } from './challenge-read.ts'

/**
 * **The challenge read through the statistics' own readers** (SMB7-C, S7; scope-warden's must-fix) — on a real journal
 * file, so the four cells it uses (`journal_day`, `setup`, `setup_outside`, `setup_named_after_close`) come from
 * `v_trades_enriched` as the page's report reads them: a change to the view that moves one of them fails here, not on his screen.
 *
 * The stats fixture (`stats-journal.ts`): five untagged trades on D1, one on D2, one open on D3. Here D2's is tagged with
 * a setup on the list, a day before D1 has his finished routine and no trade, and the challenge runs from that day.
 *
 * Red-proof, against this file alone: `readChallenge` passing `listFinishedRoutineDays` an empty set — "counts …" failed.
 */
const BEFORE_D1 = '2026-10-19'
let temp: TempDb
let account: Account
let accountId: string

beforeEach(() => {
  temp = makeTempDb()
  account = seedStatsJournal(temp.db).account
  accountId = account.id
})
afterEach(() => { temp.cleanup() })

const settle = (from: string | null, list: string[] | null): void => {
  saveGuardSettings(temp.db, accountId, { ...getGuardSettings(temp.db, accountId), allowed_setups: list, setup_challenge_from: from }, INSTANT)
}

/** D2's one trade gets a setup on the list, by his own form, at an instant — its position closed at 09:05 that day. */
const tagD2 = (at: string): void => {
  const setup = createSetup(temp.db, testId('sp2l'), { name: 'SP2L', version: '1.1', description: '', own_exit_plan: 0, rr_min_hundredths: null, day_context: null, checklist: [] }, INSTANT)
  const trade = temp.db.prepare<[string], string>(`SELECT settles_card_id FROM cards WHERE day = ? AND settles_card_id IS NOT NULL`).pluck().get(D2)
  if (trade === undefined) throw new Error('the fixture closed a trade on D2')
  updateCard(temp.db, trade, { setup_id: setup.id }, at, BY_OWNER)
}

describe('the challenge, read from the statistics’ trades', () => {
  it('counts the stats trades by their day, setup and setup lock, and the routine day with no trade', () => {
    tagD2(INSTANT)
    const note = createCard(temp.db, makeCard(accountId, { day: BEFORE_D1, body: 'No-Trade' }), 'as-recorded')
    linkNoTradeOnce(temp.db, accountId, BEFORE_D1, note.id)
    finishOnce(temp.db, accountId, BEFORE_D1, INSTANT, [], null)
    confirmPrepOnce(temp.db, accountId, D3, INSTANT) // a press without the finish: not a kept day
    settle(BEFORE_D1, ['SP2L'])
    const challenge = readChallenge({ db: temp.db, dbFile: temp.dbFile }, account, D3)
    expect(challenge).toMatchObject({ state: 'ON', from: BEFORE_D1, day_n: 4, adherent: 2, broken: [D1, D3] })
    if (challenge.state !== 'ON') throw new Error('expected the challenge on')
    expect(challenge.days.map((one) => one.state)).toEqual(['ADHERENT', 'BROKEN', 'ADHERENT', 'BROKEN'])
  })

  it('never keeps a day whose trade got its setup in the evening, after it had closed (SETUP-BULK-1, D-1188)', () => {
    tagD2(`${D2}T21:00:00+03:30`)
    settle(D2, ['SP2L'])
    expect(readChallenge({ db: temp.db, dbFile: temp.dbFile }, account, D2)).toMatchObject({ state: 'ON', day_n: 1, adherent: 0, broken: [D2] })
  })

  it('reads nothing while it is off or the account has no setup list — and the route says the same', async () => {
    settle(null, ['SP2L'])
    const routes = statsRoutes({ db: temp.db, dbFile: temp.dbFile, mediaRoot: temp.mediaRoot, exportRoot: null, newId: () => crypto.randomUUID(), pickFolder: () => Promise.resolve(null), today: () => D3, dataRoot: temp.dataRoot })
    const read = async (): Promise<Challenge> => (await (await routes.request(`/accounts/${accountId}/challenge`)).json()) as Challenge
    expect(await read()).toEqual({ state: 'OFF' })
    settle(D1, null)
    expect(await read()).toEqual({ state: 'NO_LIST', from: D1 })
    expect((await routes.request(`/accounts/${crypto.randomUUID()}/challenge`)).status).toBe(404)
  })
})

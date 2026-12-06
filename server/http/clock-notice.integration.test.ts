import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { BrokerClockNowSchema } from '../../shared/schemas/broker-clock-now.ts'
import { createAccount } from '../repository/accounts.ts'
import { listOffsets, recordOffset } from '../repository/broker-clock-offsets.ts'
import { makeAccount } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { accountBrokerDay, accountClockOf, dayEdgeOf } from './account-broker-day.ts'
import { createApp } from './app.ts'

/**
 * **The one-time notice that the broker's clock moved** (owner's ruling, day 23B-4). It reads the kept measurements only,
 * names a change once, and a dismissal is stamped once and never moved.
 *
 * **And the account's broker clock now** (CLOCK-1 C1, D-1166), the day's clock's source, in the same answer: the login's
 * last stored measurement — never another login's — read by the expression `accountBrokerDay` and `dayEdgeOf` read
 * theirs with; the three are held to one offset from one fixture here. Every whole answer below is the WHOLE answer.
 */

let temp: TempDb
beforeEach(() => {
  temp = makeTempDb()
})
afterEach(() => {
  temp.cleanup()
})

const LOGIN = 53_196_379
const OTHER_LOGIN = 53_270_668
/** A second bound account of a test: a login binds one account only. */
const SECOND_LOGIN = 53_100_002
const NOW = new Date('2026-10-27T09:00:00+03:30')

function journal(login: number | null = LOGIN) {
  const app = createApp({ db: temp.db, mediaRoot: temp.mediaRoot, dataRoot: temp.dataRoot, backupsRoot: temp.backupsRoot, now: () => NOW })
  const account = createAccount(temp.db, makeAccount({ mt5_account_number: login }))
  const keep = (broker_day: string, offset_minutes: number, measured_at: string, by: number = login ?? LOGIN) =>
    recordOffset(temp.db, { account_id: account.id, login: by, broker_day, offset_minutes, measured_at })
  const notice = async () => (await (await app.request(`/api/accounts/${account.id}/clock-notice`)).json()) as { changes: unknown[]; clock: unknown }
  const dismiss = (broker_day: string, offset_minutes: number) =>
    app.request('/api/clock-notice/dismiss', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ account_id: account.id, broker_day, offset_minutes }),
    })
  const stored = (offset_minutes: number, measured_day: string) =>
    ({ account_id: account.id, state: 'stored', broker: account.broker, offset_minutes, measured_day })
  return { app, account, keep, notice, dismiss, stored }
}

describe('the clock-change notice', () => {
  it('says nothing while the broker has only ever had one offset', async () => {
    const { keep, notice, stored } = journal()
    keep('2026-10-08', 180, '2026-10-08T12:00:00+03:30')
    keep('2026-10-20', 180, '2026-10-20T12:00:00+03:30')
    expect(await notice()).toEqual({ changes: [], clock: stored(180, '2026-10-20') })
  })

  it('names the change once a new offset is measured, and never again once dismissed', async () => {
    const { account, keep, notice, dismiss, stored } = journal()
    keep('2026-10-20', 180, '2026-10-20T12:00:00+03:30')
    keep('2026-10-26', 120, '2026-10-26T12:00:00+03:30')
    expect(await notice()).toEqual({ changes: [{ broker_day: '2026-10-26', from_minutes: 180, to_minutes: 120 }], clock: stored(120, '2026-10-26') })

    expect(await (await dismiss('2026-10-26', 120)).json()).toEqual({ dismissed: true })
    expect(await notice()).toEqual({ changes: [], clock: stored(120, '2026-10-26') })
    const [, changed] = listOffsets(temp.db, account.id)
    expect(changed?.noticed_at).toBe('2026-10-27T09:00:00+03:30')

    // A second press moves nothing: the first dismissal stands.
    expect(await (await dismiss('2026-10-26', 120)).json()).toEqual({ dismissed: false })
    expect(listOffsets(temp.db, account.id)[1]?.noticed_at).toBe('2026-10-27T09:00:00+03:30')
  })

  it('is a 404 for an account that does not exist', async () => {
    const { app } = journal()
    expect((await app.request('/api/accounts/no-such-account/clock-notice')).status).toBe(404)
  })
})

describe('the broker clock now, beside the changes (CLOCK-1 C1, D-1166)', () => {
  it('is the login’s OWN latest measurement — never another login’s, on a later broker day with another offset', async () => {
    const { keep, notice, stored } = journal()
    keep('2026-10-20', 180, '2026-10-20T12:00:00+03:30')
    keep('2026-10-26', -240, '2026-10-26T12:00:00+03:30', OTHER_LOGIN)
    // The changes still read every login, exactly as before; the clock reads the bound login alone.
    expect(await notice()).toEqual({ changes: [{ broker_day: '2026-10-26', from_minutes: 180, to_minutes: -240 }], clock: stored(180, '2026-10-20') })
  })

  it('takes the later offset of a broker day measured with two — the one in force when it ended (`clockBasis`)', async () => {
    const { keep, notice, stored } = journal()
    keep('2026-10-25', 180, '2026-10-25T06:00:00+03:30')
    keep('2026-10-25', 120, '2026-10-25T12:00:00+03:30')
    expect((await notice()).clock).toEqual(stored(120, '2026-10-25'))
  })

  it('is «unmeasured», with the account’s broker, for a login none of whose clock is kept — another login’s never stands in', async () => {
    const { account, keep, notice } = journal()
    keep('2026-10-26', 120, '2026-10-26T12:00:00+03:30', OTHER_LOGIN)
    expect((await notice()).clock).toEqual({ account_id: account.id, state: 'unmeasured', broker: account.broker })
  })

  it('is «no-login» for an account bound to none, and the notice is as before', async () => {
    const { account, notice } = journal(null)
    expect(await notice()).toEqual({ changes: [], clock: { account_id: account.id, state: 'no-login' } })
  })

  it('names its account in every state, and every answer parses by the schema the page reads it with', async () => {
    const bound = journal()
    bound.keep('2026-10-26', 120, '2026-10-26T12:00:00+03:30')
    const answers = [(await bound.notice()).clock, (await journal(SECOND_LOGIN).notice()).clock, (await journal(null).notice()).clock]
    expect(answers.map((clock) => BrokerClockNowSchema.parse(clock).state)).toEqual(['stored', 'unmeasured', 'no-login'])
    expect(BrokerClockNowSchema.parse(answers[0]).account_id).toBe(bound.account.id)
  })

  /**
   * Scope-warden's cut 2: `accountBrokerDay` and `dayEdgeOf` stay untouched, and this holds the three to one offset. The
   * fixture carries what could split them: a day measured with two offsets, and another login on a later broker day
   * with another offset. At 22:30 UTC the offset decides the broker day: +120 is 00:30 on the 28th, −240 18:30 on the 27th.
   */
  it('reads the same offset as `accountBrokerDay` and `dayEdgeOf`, from one fixture', () => {
    const { account, keep } = journal()
    keep('2026-10-25', 180, '2026-10-25T06:00:00+03:30')
    keep('2026-10-25', 120, '2026-10-25T12:00:00+03:30')
    keep('2026-10-26', -240, '2026-10-26T12:00:00+03:30', OTHER_LOGIN)
    const instant = new Date('2026-10-27T22:30:00Z')

    expect(accountClockOf(temp.db, account)).toMatchObject({ state: 'stored', offset_minutes: 120, measured_day: '2026-10-25' })
    expect(accountBrokerDay(temp.db, account, instant)).toBe('2026-10-28')
    expect(dayEdgeOf(temp.db, account, instant)).toEqual({ day: '2026-10-28', clock: { zone: 'broker', offset_minutes: 120 } })

    // No measurement of the bound login: the clock unmeasured, the other two with no broker day to name.
    const fresh = journal(SECOND_LOGIN)
    fresh.keep('2026-10-26', 120, '2026-10-26T12:00:00+03:30', OTHER_LOGIN)
    expect(accountClockOf(temp.db, fresh.account).state).toBe('unmeasured')
    expect(accountBrokerDay(temp.db, fresh.account, instant)).toBeNull()
    expect(dayEdgeOf(temp.db, fresh.account, instant)).toBeNull()

    // No login: no broker clock; `dayEdgeOf` names his own clock, `accountBrokerDay` nothing.
    const unbound = journal(null)
    expect(accountClockOf(temp.db, unbound.account).state).toBe('no-login')
    expect(accountBrokerDay(temp.db, unbound.account, instant)).toBeNull()
    expect(dayEdgeOf(temp.db, unbound.account, instant)?.clock).toEqual({ zone: 'local' })
  })
})

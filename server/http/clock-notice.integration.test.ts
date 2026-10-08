import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { createAccount } from '../repository/accounts.ts'
import { listOffsets, recordOffset } from '../repository/broker-clock-offsets.ts'
import { makeAccount } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createApp } from './app.ts'

/**
 * **The one-time notice that the broker's clock moved** (owner's ruling, day 23B-4). It reads the kept measurements only,
 * names a change once, and a dismissal is stamped once and never moved.
 */

let temp: TempDb
beforeEach(() => {
  temp = makeTempDb()
})
afterEach(() => {
  temp.cleanup()
})

const LOGIN = 53_196_379
const NOW = new Date('2026-10-27T09:00:00+03:30')

function journal() {
  const app = createApp({ db: temp.db, mediaRoot: temp.mediaRoot, dataRoot: temp.dataRoot, backupsRoot: temp.backupsRoot, now: () => NOW })
  const account = createAccount(temp.db, makeAccount({ mt5_account_number: LOGIN }))
  const keep = (broker_day: string, offset_minutes: number, measured_at: string) =>
    recordOffset(temp.db, { account_id: account.id, login: LOGIN, broker_day, offset_minutes, measured_at })
  const notice = async () => (await (await app.request(`/api/accounts/${account.id}/clock-notice`)).json()) as { changes: unknown[] }
  const dismiss = (broker_day: string, offset_minutes: number) =>
    app.request('/api/clock-notice/dismiss', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ account_id: account.id, broker_day, offset_minutes }),
    })
  return { app, account, keep, notice, dismiss }
}

describe('the clock-change notice', () => {
  it('says nothing while the broker has only ever had one offset', async () => {
    const { keep, notice } = journal()
    keep('2026-10-08', 180, '2026-10-08T12:00:00+03:30')
    keep('2026-10-20', 180, '2026-10-20T12:00:00+03:30')
    expect(await notice()).toEqual({ changes: [] })
  })

  it('names the change once a new offset is measured, and never again once dismissed', async () => {
    const { account, keep, notice, dismiss } = journal()
    keep('2026-10-20', 180, '2026-10-20T12:00:00+03:30')
    keep('2026-10-26', 120, '2026-10-26T12:00:00+03:30')
    expect(await notice()).toEqual({ changes: [{ broker_day: '2026-10-26', from_minutes: 180, to_minutes: 120 }] })

    expect(await (await dismiss('2026-10-26', 120)).json()).toEqual({ dismissed: true })
    expect(await notice()).toEqual({ changes: [] })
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

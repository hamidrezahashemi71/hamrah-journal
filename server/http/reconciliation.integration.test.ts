import { createServer, type Server } from 'node:http'

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import type { Reconciliation } from '../../shared/reconcile/reconcile.ts'
import type { DealsSnapshot } from '../../shared/schemas/deal.ts'
import type { TerminalSnapshot } from '../../shared/schemas/terminal.ts'
import { createAccount } from '../repository/accounts.ts'
import { recordOffset } from '../repository/broker-clock-offsets.ts'
import { DEALS, DEALS_CLOCK_STUCK } from '../test-support/deals-snapshot.ts'
import { makeAccount } from '../test-support/fixtures.ts'
import { listenFetchable } from '../test-support/fetchable-port.ts'
import { SNAPSHOT } from '../test-support/terminal-snapshot.ts'
import { connectorAt } from '../test-support/terminal-source.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createApp } from './app.ts'
import type { DaySyncAnswer } from './day-sync.ts'
import { mountTerminal } from './terminal.ts'

/**
 * **The reconciliation badge's read, through the real app** (day 23B-2), against a stand-in connector answering
 * `/snapshot` with MetaTrader's balance and `/deals` with his 2026-10-06. The acceptance, in miniature: ⚠ with every
 * cause named and nothing unexplained, then one "sync what's missing", then ✅. **Never a false ✅** is the other half:
 * a cent off, an absent terminal, another login, an unreadable history.
 */

let temp: TempDb
let fake: Server | null = null
const originalTz = process.env.TZ

beforeAll(() => {
  process.env.TZ = 'Asia/Tehran'
})
afterAll(() => {
  process.env.TZ = originalTz
})
beforeEach(() => {
  temp = makeTempDb()
})
afterEach(async () => {
  temp.cleanup()
  if (fake !== null) await new Promise<void>((resolve) => { fake?.close(() => { resolve() }) })
  fake = null
})

const HIS_LOGIN = 53_196_379
const INITIAL = 1_000_000
/** MetaTrader after the fixture's five deals: 10,000.00 − 1.21 of entry commission + 5.19 − 189.37. */
const MT5_AFTER = INITIAL - 121 + 519 - 18_937

interface Terminal {
  readonly balance?: number
  readonly login?: number
  readonly deals?: DealsSnapshot | 503
}

async function journal(terminal: Terminal = {}) {
  const login = terminal.login ?? HIS_LOGIN
  const snapshot: TerminalSnapshot = { ...SNAPSHOT, account: { ...SNAPSHOT.account, number: login, balance_minor: terminal.balance ?? MT5_AFTER } }
  const deals = terminal.deals ?? { ...DEALS, account: { ...DEALS.account, number: login } }
  fake = createServer((request, response) => {
    const path = new URL(request.url ?? '', 'http://x').pathname
    if (path === '/deals' && deals === 503) {
      response.writeHead(503, { 'Content-Type': 'application/json' })
      response.end(JSON.stringify({ ok: false, reason: 'terminal', error: 'the terminal went away' }))
      return
    }
    response.writeHead(200, { 'Content-Type': 'application/json' })
    response.end(JSON.stringify(path === '/snapshot' ? snapshot : deals))
  })
  const port = await listenFetchable(fake)
  const app = createApp({ db: temp.db, mediaRoot: temp.mediaRoot, dataRoot: temp.dataRoot, backupsRoot: temp.backupsRoot })
  mountTerminal(app, connectorAt(`http://127.0.0.1:${String(port)}`), temp.db)
  const account = createAccount(temp.db, makeAccount({
    name: 'Alpari_Demo_2', mt5_account_number: HIS_LOGIN, opened_on: '2026-10-06', initial_balance_minor: INITIAL,
  }))
  const badge = async (): Promise<Reconciliation> =>
    (await (await app.request(`/api/terminal/reconciliation?account=${account.id}`)).json()) as Reconciliation
  /** Every row the preview ticks, less any he unticks. */
  const syncWhatIsMissing = async (untick: readonly string[] = []): Promise<number> => {
    const seen = (await (await app.request(`/api/terminal/missing-sync?account=${account.id}`)).json()) as DaySyncAnswer
    const offered = seen.proposal?.ok === true ? seen.proposal.rows.filter((row) => row.choice === 'write').map((row) => row.ticket) : []
    const ticked = offered.filter((ticket) => !untick.includes(ticket))
    const response = await app.request('/api/terminal/missing-sync', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ account: account.id, fingerprint: seen.fingerprint, ticked }),
    })
    return response.status
  }
  return { account, app, badge, syncWhatIsMissing }
}

describe('the reconciliation badge', () => {
  it('is ⚠ before the sync, naming every missing deal; one "sync what’s missing" later it is ✅', async () => {
    const { badge, syncWhatIsMissing } = await journal()
    const before = await badge()
    expect(before.state).toBe('differs')
    if (before.state !== 'differs') return
    expect([before.difference_minor, before.causes.length, before.unexplained_minor, before.causes_unknown]).toEqual([MT5_AFTER - INITIAL, 5, 0, null])

    expect(await syncWhatIsMissing()).toBe(201)
    expect(await badge()).toEqual({ state: 'reconciled', journal_minor: MT5_AFTER, mt5_minor: MT5_AFTER })
  })

  /**
   * **Acceptance 2 (23B-4): a deposit made after the first trade reaches ✅ only once its `#balance` row is synced.**
   * +500.00 at broker 16:31:40 on 10-06: MetaTrader's balance holds it, the initial balance does not. It is named as an
   * unsynced `#balance` with its full amount; synced with everything but it, the badge is still ⚠ by exactly 500.00.
   */
  it('reaches ✅ on a mid-history deposit only after its #balance row is synced', async () => {
    const deposit = { ticket: 'DEAL:400000001', broker_time_unix: 1_791_304_300, amount_minor: 50_000 }
    const deals: DealsSnapshot = { ...DEALS, account: { ...DEALS.account, number: HIS_LOGIN }, balance_deals: [...DEALS.balance_deals, deposit] }
    const { badge, syncWhatIsMissing } = await journal({ deals, balance: MT5_AFTER + 50_000 })

    const before = await badge()
    expect(before.state === 'differs' && [before.difference_minor, before.unexplained_minor]).toEqual([MT5_AFTER - INITIAL + 50_000, 0])
    expect(before.state === 'differs' && before.causes.filter((cause) => cause.ticket === deposit.ticket)).toEqual([
      { cause: 'unsynced', ticket: deposit.ticket, day: '2026-10-06', kind: 'BALANCE', effect_minor: 50_000, held_back: null },
    ])

    expect(await syncWhatIsMissing([deposit.ticket])).toBe(201)
    const without = await badge()
    expect(without.state === 'differs' && [without.difference_minor, without.causes.map((cause) => cause.ticket), without.unexplained_minor])
      .toEqual([50_000, [deposit.ticket], 0])

    expect(await syncWhatIsMissing()).toBe(201)
    expect(await badge()).toEqual({ state: 'reconciled', journal_minor: MT5_AFTER + 50_000, mt5_minor: MT5_AFTER + 50_000 })
  })

  it('is ⚠ by one cent, not ✅', async () => {
    const { badge, syncWhatIsMissing } = await journal({ balance: MT5_AFTER + 1 })
    await syncWhatIsMissing()
    const after = await badge()
    expect(after.state === 'differs' && [after.difference_minor, after.causes, after.unexplained_minor]).toEqual([1, [], 1])
  })

  it('cannot reconcile when no connector answers', async () => {
    const app = createApp({ db: temp.db, mediaRoot: temp.mediaRoot, dataRoot: temp.dataRoot, backupsRoot: temp.backupsRoot })
    mountTerminal(app, connectorAt('http://127.0.0.1:9'), temp.db)
    const account = createAccount(temp.db, makeAccount({ mt5_account_number: HIS_LOGIN, initial_balance_minor: MT5_AFTER }))
    const answer = (await (await app.request(`/api/terminal/reconciliation?account=${account.id}`)).json()) as Reconciliation
    expect(answer).toEqual({ state: 'unavailable', unavailable: { reason: 'connector' } })
  })

  it('cannot reconcile against another login, even when the figures would agree', async () => {
    const { badge } = await journal({ login: 61_000_001, balance: INITIAL })
    expect(await badge()).toEqual({
      state: 'unavailable', unavailable: { reason: 'binding', binding: 'mismatched', terminal_login: 61_000_001 },
    })
  })

  it('keeps the difference when the history cannot be read, saying the causes are unknown', async () => {
    const { badge } = await journal({ deals: 503 })
    const answer = await badge()
    expect(answer.state === 'differs' && [answer.difference_minor, answer.causes_unknown]).toEqual([
      MT5_AFTER - INITIAL, { reason: 'history', detail: 'terminal' },
    ])
  })

  it('is a 404 for an account that does not exist', async () => {
    const { app } = await journal()
    expect((await app.request('/api/terminal/reconciliation?account=nobody')).status).toBe(404)
  })
})

/**
 * **A weekend** (D-380): the deals read cannot measure the clock. With his Friday measurement stored for this login, the
 * badge still names every missing deal, and "sync what's missing" still brings it to ✅. With none, the causes are
 * unknown for the clock's reason, as before — the comparison itself never needed a clock.
 */
describe('the reconciliation badge on a weekend', () => {
  const STUCK = { ...DEALS_CLOCK_STUCK, account: { ...DEALS_CLOCK_STUCK.account, number: HIS_LOGIN } }
  const friday = (accountId: string, login: number): void => {
    recordOffset(temp.db, { account_id: accountId, login, broker_day: '2026-10-09', offset_minutes: 180, measured_at: '2026-10-09T18:00:00+03:30' })
  }

  it('names every missing deal by his stored Friday measurement, and one "sync what’s missing" later is ✅', async () => {
    const { account, badge, syncWhatIsMissing } = await journal({ deals: STUCK })
    friday(account.id, HIS_LOGIN)
    const before = await badge()
    expect(before.state === 'differs' && [before.causes.length, before.unexplained_minor, before.causes_unknown]).toEqual([5, 0, null])
    expect(await syncWhatIsMissing()).toBe(201)
    expect(await badge()).toEqual({ state: 'reconciled', journal_minor: MT5_AFTER, mt5_minor: MT5_AFTER })
  })

  it.each([['no measurement stored', null], ['only another login\'s', 53_080_421]] as const)(
    'cannot name the causes with %s — the clock is the reason given',
    async (_label, login) => {
      const { account, badge } = await journal({ deals: STUCK })
      if (login !== null) friday(account.id, login)
      const before = await badge()
      expect(before.state === 'differs' && before.causes_unknown?.reason).toBe('clock')
    },
  )
})

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import type { Page } from '@playwright/test'
import { Hono } from 'hono'

import { openDb } from '../server/db/connection.ts'
import { dataPathsOf } from '../server/db/paths.ts'
import { NoBrokerClock } from '../server/executor/cancel.ts'
import { createExecFiles } from '../server/executor/exec-files.ts'
import { createExecutorPass } from '../server/executor/pass.ts'
import { createExecutorTokenStore } from '../server/executor/token-store.ts'
import { executorRoutes } from '../server/http/executor-routes.ts'
import type { JudgedDay } from '../server/live/judged-day.ts'
import { recordOffset } from '../server/repository/broker-clock-offsets.ts'
import { getExecutorOrder, listOrdersOfPlan } from '../server/repository/executor-orders.ts'
import { autoRecord } from '../server/live/auto-record.ts'
import { getAccount } from '../server/repository/accounts.ts'
import { NO_QUOTES } from '../server/terminal/quote-source.ts'
import { DEALS } from '../server/test-support/deals-snapshot.ts'
import { flatTerminal } from '../server/test-support/flat-terminal.ts'
import { formatAck, formatHeartbeat, type Ack } from '../shared/executor/protocol.ts'
import { evaluate } from '../shared/live-guard/evaluate.ts'
import { deal, facts } from '../shared/live-guard/test-facts.ts'
import type { Deal } from '../shared/schemas/deal.ts'
import type { ExecutorOrder } from '../shared/schemas/executor-order.ts'

/**
 * **The executor's own routes, with a guard and an EA, for a page that has neither** (PLAN-PARTS-2, D-1238). A browser run's
 * server reads no MetaTrader, so every send there is refused by its gates (`plan-executor.spec.ts`). Here the page's
 * `/api/executor/**` calls are answered by the SAME routes, run in this process over the shard's own journal — with a guard's
 * judging of an empty day, MetaTrader flat, and **a temp folder for the request files**: never the server's, never his (rule 18).
 * The EA is played by `answers`: an ack file, then the real pass's tick. What is stubbed is what the day says; the gates, the
 * ledger, the files and the page are the real ones.
 *
 * The clock is noon on the broker's clock, UTC+3, of `day` — so no run is near a rollover, whatever the hour — **and the page is put
 * on it too**: it judges a cancel's wait and an order's expiry by its own clock, so on the real one both were long over in a run
 * after noon (red at 13:55 Tehran, 2026-12-26, green the same morning).
 *
 * **The pass reads the whole journal, and a shard's holds other specs' orders**: `plan-executor.spec.ts` leaves one placed on an
 * account whose clock was never measured. The server reports that and goes on; so does this door — a report on an order of its
 * own account, or of any other kind, still fails the test (red in the gate of 2026-12-26, green alone).
 */
export interface ExecutorDoor {
  /** The request files on disk, in their ids' order. */
  requests(): string[]
  orders(planId: string): ExecutorOrder[]
  /** The EA's next answer to an order, read by the pass. */
  answers(order: Pick<ExecutorOrder, 'id'>, n: number, ack: Partial<Ack> & Pick<Ack, 'status'>): void
  /** The guard reads the same day again, a second later: a read of the deals made after an order ended (S7's own rule). */
  readsDealsAgain(): void
  /** MetaTrader's deals of the day, recorded as the guard's tick records them (`autoRecord`) — the tick itself reads no MetaTrader here. */
  records(deals: readonly Deal[]): void
  close(): void
}

const BLANK = { order: null, position: null, type: null, price: null, sl: null, tp: null, lots: null, code: null, reason: null, cause: null } as const

export async function openExecutorDoor(page: Page, { accountId, login, day, root }: { accountId: string; login: number; day: string; root: string }): Promise<ExecutorDoor> {
  const db = openDb(dataPathsOf(root).dbFile)
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-e2e-exec-'))
  const now = new Date(`${day}T09:00:00Z`)
  const dayStartUnix = Date.parse(`${day}T00:00:00Z`) / 1000
  const noon = dayStartUnix + 12 * 3600
  db.prepare('UPDATE accounts SET mt5_account_number = ? WHERE id = ?').run(login, accountId)
  recordOffset(db, { account_id: accountId, login, broker_day: day, offset_minutes: 180, measured_at: now.toISOString() })
  const token = createExecutorTokenStore(path.join(folder, 'secrets'))
  token.write('e2e-door-0123456789wxyz')
  const beat = path.join(folder, `heartbeat-${String(login)}.txt`)
  fs.writeFileSync(beat, formatHeartbeat({ login, mode: 'DRY_RUN', enabled: true, trade_allowed: true, magic: 26_102_201, version: '1.02' }, `${day}T12:00:00`))
  fs.utimesSync(beat, now, now)
  // An empty day with no limit of his: every rule passes, and gold's newest opening paid 1.00 for 0.05 lot.
  const guard = { ...facts({ limits: { daily_loss_max_bp: null, risk_pct_max_bp: null } }), brokerNowUnix: noon, dayStartUnix, contexts: [] }
  let readAt = now.getTime()
  const judged: Omit<JudgedDay, 'dealsAtMs'> = {
    accountId, facts: guard, evaluation: evaluate(guard, []), atMs: now.getTime(),
    deals: [deal({ entry: 'IN', commission_minor: -100, volume_lots_hundredths: 5, broker_time_unix: noon - 2 * 86_400 })],
  }
  const deps = {
    db, files: createExecFiles({ folder, override: true }), token, judgedOf: (id: string) => (id === accountId ? { ...judged, dealsAtMs: readAt } : null), now: () => now,
    randomBytes: (size: number) => crypto.getRandomValues(new Uint8Array(size)), quotes: NO_QUOTES, terminal: flatTerminal(login),
  }
  const ofAnotherAccount = (cause: unknown): boolean =>
    cause instanceof NoBrokerClock && cause.orderIds.every((id) => { const owner = getExecutorOrder(db, id)?.account_id; return owner !== undefined && owner !== accountId })
  await page.clock.setFixedTime(now)
  const app = new Hono().route('/api/executor', executorRoutes(deps))
  await page.route('**/api/executor/**', async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    const body = request.postData()
    const response = await app.request(`${url.pathname}${url.search}`, { method: request.method(), headers: { 'content-type': 'application/json' }, ...(body === null ? {} : { body }) })
    await route.fulfill({ status: response.status, contentType: 'application/json', body: await response.text() })
  })
  return {
    requests: () => fs.readdirSync(folder).filter((name) => name.startsWith('req-')).sort(),
    orders: (planId) => listOrdersOfPlan(db, planId),
    answers(order, n, ack) {
      fs.writeFileSync(path.join(folder, `ack-${String(login)}-${order.id}-${String(n)}.txt`), formatAck({ ...BLANK, id: order.id, at_broker: `${day}T12:00:05`, ...ack }))
      createExecutorPass({ ...deps, report: (cause) => { if (!ofAnotherAccount(cause)) throw cause instanceof Error ? cause : new Error(String(cause)) } }).tick()
    },
    readsDealsAgain() { readAt += 1_000 },
    records(deals) {
      const account = getAccount(db, accountId)
      if (account === null) throw new Error('no account')
      const snapshot = {
        ...DEALS, account: { ...DEALS.account, number: login, balance_minor: account.initial_balance_minor },
        deals: [...deals], deals_refused: [], opening_orders: [], orders: [], orders_refused: [], balance_deals: [], balance_deal_times: [],
      }
      autoRecord({ db, account, snapshot, brokerDay: day, recorder: null, now, newId: () => crypto.randomUUID() })
    },
    close() {
      db.close()
      fs.rmSync(folder, { recursive: true, force: true })
    },
  }
}

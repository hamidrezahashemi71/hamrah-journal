import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'
import { z } from 'zod'

import { proposeSync } from '../../shared/day-sync/propose.ts'
import type { Account } from '../../shared/schemas/account.ts'
import type { DealsReading } from '../../shared/schemas/deal.ts'
import { IdSchema } from '../../shared/schemas/primitives.ts'
import { bindingOf } from '../../shared/terminal-fill.ts'
import type { Db } from '../db/connection.ts'
import { daySyncFingerprint } from '../domain/day-sync-fingerprint.ts'
import { getAccount } from '../repository/accounts.ts'
import { listLiveCardsFrom } from '../repository/card-batch.ts'
import { readSyncFacts } from '../repository/sync-journal.ts'
import { clockSymbolFor } from '../repository/clock-symbol.ts'
import { NO_BARS, type BarsSource } from '../terminal/bars-source.ts'
import type { TerminalSource } from '../terminal/connector.ts'
import { loginOf, type DaySyncAnswer } from './day-sync.ts'
import { historyWindowFor } from './deal-windows.ts'
import { recordMeasuredClock } from './record-clock.ts'
import { fillClosedVolumesOf } from './closed-volume-pass.ts'
import { fillOrderTypesOf } from './order-type-pass.ts'
import { fillClosedExcursions } from './excursion-pass.ts'
import { applySync, ChoicesShape } from './sync-apply.ts'
import { SHIPPED_NEW_PLAN_ON_CHART, type NewPlanOnChart } from '../plan-chart/settings-store.ts'

/**
 * **The read and the proposal for one account**, or null for an account that does not exist — what the preview shows,
 * what the apply recomputes, and what the reconciliation names its causes from (`reconciliation.ts`).
 */
export async function readMissing(
  source: TerminalSource,
  db: Db,
  accountId: string,
  now: Date,
  signal: AbortSignal,
): Promise<{ readonly account: Account; readonly answer: DaySyncAnswer; readonly reading: DealsReading } | null> {
  const account = getAccount(db, accountId)
  if (account === null) return null
  const window = historyWindowFor(account.opened_on, now)
  const reading = await source.readHistory(window.from, window.to, signal, clockSymbolFor(db, account.id))
  if (reading.state !== 'present') {
    return { account, reading, answer: { connector_url: source.url, reading, proposal: null, fingerprint: null } }
  }
  recordMeasuredClock(db, account, reading.snapshot, now) // the clock's history, before 10-25 (23B-3)
  // Every trade since the account opened whose order type is blank takes it from this read (GREEN-4, D-983) — before the
  // facts below are read, so the confirm's recomputed proposal meets the cards the preview did (the day sync's reason).
  fillOrderTypesOf(db, account, { login: reading.snapshot.account.number, deals: reading.snapshot.deals, orders: reading.snapshot.orders }, now)
  const proposal = proposeSync({
    snapshot: reading.snapshot,
    ...readSyncFacts(db, account, reading.snapshot.account.number), // after the record above, so this read's own clock is kept first (23B-4)
    // The read starts a broker day before the account opened, so it always holds the opening (23B-4).
    balanceFacts: { initialBalanceMinor: account.initial_balance_minor, readsTheOpening: true },
    binding: bindingOf(account.mt5_account_number, reading.snapshot.account.number),
    stopReads: null, // the stops arrive through the day sync; log reads here were cut (D-371)
    inScope: (day) => day >= account.opened_on,
    openedOn: account.opened_on,
    scopeCards: listLiveCardsFrom(db, account.id, account.opened_on),
  })
  return {
    account,
    reading,
    answer: { connector_url: source.url, reading: { state: 'present', account: loginOf(reading.snapshot) }, proposal, fingerprint: daySyncFingerprint(proposal) },
  }
}

/**
 * **"Sync what's missing": every day since the account opened, one preview, one confirm** (day 23B-2, the queue's
 * 23B-2 additions). The day sync's engine with every day from `opened_on` in scope, so a `#trade` row on one day and
 * the `#result` row settling it on the next link in the same write. **Nothing before `opened_on`**: the initial balance
 * is the balance at the start of that day (ADDENDUM_balance_and_adjustments §5), so every older fact is already in it.
 *
 * Same rules as the day sync, because it is the same apply (`sync-apply.ts`): a preview, a fingerprint, one
 * transaction, tickets only from the client; an unmeasured clock or another login refuses it whole.
 */
export function missingSyncRoutes(source: TerminalSource, db: Db, now: () => Date = () => new Date(), bars: BarsSource = NO_BARS, newPlanOnChart: NewPlanOnChart = SHIPPED_NEW_PLAN_ON_CHART) {
  const answer = (accountId: string, signal: AbortSignal) => readMissing(source, db, accountId, now(), signal)

  return new Hono()
    .get('/', async (c) => {
      const found = await answer(c.req.query('account') ?? '', c.req.raw.signal)
      if (found === null) return c.json({ error: 'not found' } as const, 404)
      // Every result since the account opened whose closed volume is still blank takes it from this read (UX-5, D-498).
      if (found.reading.state === 'present') fillClosedVolumesOf(db, found.account, { login: found.reading.snapshot.account.number, deals: found.reading.snapshot.deals }, now())
      return c.json(found.answer)
    })

    .post('/', zValidator('json', z.strictObject({ account: IdSchema, ...ChoicesShape })), async (c) => {
      const body = c.req.valid('json')
      const found = await answer(body.account, c.req.raw.signal)
      if (found === null) return c.json({ error: 'not found' } as const, 404)
      const outcome = applySync(db, found.account, found.answer, body, now(), newPlanOnChart())
      if (outcome.status === 201) {
        // The positions whose closes this confirm wrote take how far they went — the day sync's pass, after the write (D-477).
        if (found.reading.state === 'present') {
          const { deals, account: login } = found.reading.snapshot
          const tickets = new Set(outcome.written.map((card) => card.mt5_ticket))
          await fillClosedExcursions({ db, bars }, { account: found.account, login: login.number, deals, closings: deals.filter((deal) => tickets.has(deal.ticket)), now: now(), signal: c.req.raw.signal })
        }
        return c.json({ written: outcome.written }, 201)
      }
      if (outcome.status === 400) return c.json({ error: outcome.error } as const, 400)
      return c.json({ error: outcome.error, answer: found.answer } as const, 409)
    })
}

export const MISSING_SYNC_PATH = '/missing-sync'

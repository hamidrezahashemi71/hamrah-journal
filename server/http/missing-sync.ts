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
import { listOffsetsFor } from '../repository/broker-clock-offsets.ts'
import { listDeletedTicketedCards, listLiveCardsFrom, listTicketedCards } from '../repository/card-batch.ts'
import { listOpenPlans } from '../repository/open-plans.ts'
import { closedPlanIds } from '../repository/plan-closures.ts'
import { listInstruments } from '../repository/instruments.ts'
import type { TerminalSource } from '../terminal/connector.ts'
import type { DaySyncAnswer } from './day-sync.ts'
import { recordMeasuredClock } from './record-clock.ts'
import { applySync, ChoicesShape } from './sync-apply.ts'
import { historyWindowFor } from './terminal-deals.ts'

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
  const reading = await source.readHistory(window.from, window.to, signal)
  if (reading.state !== 'present') {
    return { account, reading, answer: { connector_url: source.url, reading, proposal: null, fingerprint: null } }
  }
  recordMeasuredClock(db, account, reading.snapshot, now) // the clock's history, before 10-25 (23B-3)
  const proposal = proposeSync({
    snapshot: reading.snapshot,
    clockHistory: listOffsetsFor(db, account.id, reading.snapshot.account.number),
    // The read starts a broker day before the account opened, so it always holds the opening (23B-4).
    balanceFacts: { initialBalanceMinor: account.initial_balance_minor, readsTheOpening: true }, // after the record above, so this read's own is kept first (23B-4)
    instruments: listInstruments(db),
    binding: bindingOf(account.mt5_account_number, reading.snapshot.account.number),
    ticketed: listTicketedCards(db, account.id),
    deletedTicketed: listDeletedTicketedCards(db, account.id),
    openPlans: listOpenPlans(db, account.id),
    closedPlanIds: closedPlanIds(db, account.id),
    stopReads: null, // the stops arrive through the day sync; log reads here were cut (D-371)
    inScope: (day) => day >= account.opened_on,
    openedOn: account.opened_on,
    scopeCards: listLiveCardsFrom(db, account.id, account.opened_on),
  })
  return {
    account,
    reading,
    answer: { connector_url: source.url, reading: { state: 'present' }, proposal, fingerprint: daySyncFingerprint(proposal) },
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
export function missingSyncRoutes(source: TerminalSource, db: Db, now: () => Date = () => new Date()) {
  const answer = (accountId: string, signal: AbortSignal) => readMissing(source, db, accountId, now(), signal)

  return new Hono()
    .get('/', async (c) => {
      const found = await answer(c.req.query('account') ?? '', c.req.raw.signal)
      return found === null ? c.json({ error: 'not found' } as const, 404) : c.json(found.answer)
    })

    .post('/', zValidator('json', z.strictObject({ account: IdSchema, ...ChoicesShape })), async (c) => {
      const body = c.req.valid('json')
      const found = await answer(body.account, c.req.raw.signal)
      if (found === null) return c.json({ error: 'not found' } as const, 404)
      const outcome = applySync(db, body.account, found.answer, body, now())
      if (outcome.status === 201) return c.json({ written: outcome.written }, 201)
      if (outcome.status === 400) return c.json({ error: outcome.error } as const, 400)
      return c.json({ error: outcome.error, answer: found.answer } as const, 409)
    })
}

export const MISSING_SYNC_PATH = '/missing-sync'

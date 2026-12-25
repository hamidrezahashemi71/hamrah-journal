import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { CARD_KINDS } from '../../shared/card-kinds/index.ts'
import type { Card } from '../../shared/schemas/card.ts'
import type { ExecutorOrder } from '../../shared/schemas/executor-order.ts'
import { createAccount, setAccountArchived } from '../repository/accounts.ts'
import { recordOffset } from '../repository/broker-clock-offsets.ts'
import { listRevisions } from '../repository/card-revisions.ts'
import { createCard } from '../repository/cards.ts'
import { insertExecutorOrder } from '../repository/executor-orders.ts'
import { saveExecRules } from '../repository/guard-settings.ts'
import { listOpenPlans } from '../repository/open-plans.ts'
import { getClosure, reopenPlan } from '../repository/plan-closures.ts'
import { markMissed, unmarkMissed } from '../repository/plan-missed.ts'
import { holdByHand, releaseHandHold } from '../repository/plan-hand-holds.ts'
import { makeAccount, makeCardOfKind, testId } from '../test-support/fixtures.ts'
import { defineForEveryNewAccount, makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import type { Dealt } from '../../shared/plan-lapse.ts'
import { createLapsePass } from './pass.ts'

/**
 * **The lapse pass on a real journal** (UX-11 item 14, D-1030): it closes an open plan once its moment has come — as the
 * rule (`plan-lapse.test.ts`) says, with the account's minutes, its broker day by the measured clock — in one
 * transaction with its history line by `system`, `closed_at` the moment it lapsed; never a plan whose order may be in
 * MetaTrader, nor one the day's deals name filled; and a reopen restarts it. Red-proofs, each against this file alone:
 * the pass closing a minute early (`lapse.at > now + 60 s`) — "not a minute early" red; `dealtOf` not handed to the rule
 * — "the day's deals name" red; `lastReopenOf` answering null — "a reopen restarts it" red; a `null` `dealtOf` read as
 * "none" — "waits while the day's deals are not known" red; «از دست رفت»'s undo left out of `lastReopenOf` — "taken back"
 * red (data-integrity-reviewer's M1, M2). The holds (UX-11A2, D-1037): the table's row not handed to the rule — "held by
 * hand" red; `editHeld` not asked — "in front of him" red.
 */
const LOGIN = 53_196_379
const DAY = '2026-11-19'
const WRITTEN = '2026-11-19T08:00:00.000Z' // 11:30 Tehran, 10:00 broker (UTC+2)
const at = (iso: string): Date => new Date(iso)
const plus = (iso: string, minutes: number): Date => new Date(Date.parse(iso) + minutes * 60_000)

let temp: TempDb
let accountId: string
/** The guard's last read of the day's deals — after every answer below, naming none; null: no judging yet. */
let dealt: Dealt | null

beforeEach(() => {
  temp = makeTempDb()
  defineForEveryNewAccount(temp.db)
  accountId = createAccount(temp.db, makeAccount({ name: 'Alpari-Demo', mt5_account_number: LOGIN })).id
  recordOffset(temp.db, { account_id: accountId, login: LOGIN, broker_day: DAY, offset_minutes: 120, measured_at: '2026-11-19T07:00:00+03:30' })
  dealt = { tickets: new Set(), dealsAtMs: Date.parse('2026-11-21T00:00:00.000Z') }
  editing = new Set()
})
afterEach(() => { temp.cleanup() })

/** The plans he has in front of him — editing, or their send dialog open (`holds.ts`'s store, played here). */
let editing = new Set<string>()
const pass = () => createLapsePass({ db: temp.db, newId: () => testId('closure'), dealtOf: () => dealt, editHeld: (cardId) => editing.has(cardId), report: () => undefined })

function plan(overrides: Partial<Card> = {}): Card {
  return createCard(temp.db, makeCardOfKind(accountId, CARD_KINDS.PLAN, {
    day: DAY, occurred_at: '2026-11-19T11:30:00+03:30', symbol: 'XAUUSD', direction: 'LONG', entry_price_scaled: 415_000,
    volume_lots_hundredths: 10, stop_price_scaled: null, target_price_scaled: null, created_at: WRITTEN, updated_at: WRITTEN, ...overrides,
  }), { by: 'owner' })
}

let n = 0
function order(planId: string, status: ExecutorOrder['status'], updated: string, extra: Partial<ExecutorOrder> = {}): void {
  n += 1
  insertExecutorOrder(temp.db, {
    id: `order${String(100 + n)}`, account_id: accountId, plan_card_id: planId, login: LOGIN, status, refusal: null, retcode: null,
    risk_minor: 5_000, expires_broker: '2026-11-19T11:00:00', order_ticket: `ORDER:${String(356_967_000 + n)}`, position_ticket: null,
    cancel_id: null, cancel_reason: null, cancel_refusal: null, cancel_retcode: null, cancel_try: null, part: null, part_of: null, doubt: null, settled_by: null, settled_at: null, cancel_at: null, cancel_price: null, cancel_when: null, expiry_kind: null,
    ended_broker: status === 'EXPIRED' || status === 'REMOVED' ? '2026-11-19T11:00:00' : null, ended_cause: null, expires_at: null, replaces: null,
    last_ack_n: 1, created_at: '2026-11-19T08:05:00.000Z', updated_at: updated, ...extra,
  })
}

const open = (): string[] => listOpenPlans(temp.db, accountId).map((card) => card.id)
const closureLines = (cardId: string) => listRevisions(temp.db, cardId).toReversed()
  .flatMap((revision) => revision.changes.filter((change) => change.field === 'plan_closure').map((change) => [revision.actor, change.from, change.to]))

describe('a plan never sent', () => {
  it('closes «بسته شد» the account’s minutes after it was written — not a minute early — with its line by the system', () => {
    const typed = plan()
    expect(pass().tick(plus(WRITTEN, 59))).toBe(0)
    expect(open()).toEqual([typed.id])
    expect(pass().tick(plus(WRITTEN, 60))).toBe(1)
    expect(open()).toEqual([])
    expect(getClosure(temp.db, typed.id)).toMatchObject({ source: 'LAPSED', order_ticket: null })
    // Closed at the moment it lapsed, written at the moment the pass saw it.
    expect(Date.parse(getClosure(temp.db, typed.id)?.closed_at ?? '')).toBe(plus(WRITTEN, 60).getTime())
    expect(closureLines(typed.id)).toEqual([['system', null, 'LAPSED']])
    expect(pass().tick(plus(WRITTEN, 120))).toBe(0) // once, by construction
  })

  it('reads the account’s own minutes', () => {
    saveExecRules(temp.db, accountId, { executor_enabled: 0, plan_lapse_minutes: 90 }, WRITTEN)
    const typed = plan()
    expect(pass().tick(plus(WRITTEN, 60))).toBe(0)
    expect(pass().tick(plus(WRITTEN, 90))).toBe(1)
    expect(getClosure(temp.db, typed.id)?.source).toBe('LAPSED')
  })

  it('a prep-born plan waiting for its trigger lives to its broker day’s end − 15, by the measured clock', () => {
    const awaiting = plan({ trigger_required: 1 })
    // Broker midnight after 2026-11-19 at UTC+2 is 22:00Z; fifteen minutes before it, 21:45Z.
    expect(pass().tick(at('2026-11-19T21:44:59.000Z'))).toBe(0)
    expect(pass().tick(at('2026-11-19T21:45:00.000Z'))).toBe(1)
    expect(getClosure(temp.db, awaiting.id)?.source).toBe('LAPSED')
  })
})

describe('a plan whose order ended', () => {
  it('closes «منقضی شد» fifteen minutes after its order expired, when nothing was sent again', () => {
    const sent = plan()
    order(sent.id, 'EXPIRED', '2026-11-19T09:00:00.000Z')
    expect(pass().tick(at('2026-11-19T09:14:00.000Z'))).toBe(0)
    expect(pass().tick(at('2026-11-19T09:15:00.000Z'))).toBe(1)
    expect(getClosure(temp.db, sent.id)?.source).toBe('EXPIRED')
  })

  it('never while its order is live — a day later, at the day’s end, whatever', () => {
    const live = plan()
    order(live.id, 'PLACED', '2026-11-19T08:06:00.000Z', { ended_broker: null })
    expect(pass().tick(at('2026-11-20T09:00:00.000Z'))).toBe(0)
    expect(open()).toEqual([live.id])
  })

  // data-integrity-reviewer's M1: the first tick after a start has no judging, and a failed read hands on no deals.
  it('waits while the day’s deals are not known — no judging yet — and a plan never sent does not', () => {
    dealt = null
    const sent = plan()
    order(sent.id, 'EXPIRED', '2026-11-19T09:00:00.000Z')
    const typed = plan()
    expect(pass().tick(at('2026-11-19T12:00:00.000Z'))).toBe(1)
    expect(open()).toEqual([sent.id])
    expect(getClosure(temp.db, typed.id)?.source).toBe('LAPSED')
    dealt = { tickets: new Set(), dealsAtMs: at('2026-11-19T12:00:05.000Z').getTime() }
    expect(pass().tick(at('2026-11-19T12:00:05.000Z'))).toBe(1)
    expect(getClosure(temp.db, sent.id)?.source).toBe('EXPIRED')
  })

  it('never when the day’s deals name its order filled, whatever its row says', () => {
    const filled = plan()
    order(filled.id, 'REMOVED', '2026-11-19T09:00:00.000Z')
    dealt = { tickets: new Set([`ORDER:${String(356_967_000 + n)}`]), dealsAtMs: Date.parse('2026-11-21T00:00:00.000Z') }
    expect(pass().tick(at('2026-11-19T12:00:00.000Z'))).toBe(0)
    expect(open()).toEqual([filled.id])
  })
})

describe('what the pass leaves alone, and a reopen', () => {
  it('a plan holding a MetaTrader ticket (the broker’s), and every plan of an archived account', () => {
    const ticketed = plan({ mt5_ticket: 'ORDER:385836186', plan_source: 'PENDING_ORDER' })
    expect(pass().tick(plus(WRITTEN, 600))).toBe(0)
    expect(open()).toEqual([ticketed.id])
    plan()
    setAccountArchived(temp.db, accountId, WRITTEN)
    expect(pass().tick(plus(WRITTEN, 600))).toBe(0)
  })

  it('a reopen restarts it: the account’s minutes from the reopen', () => {
    const typed = plan()
    expect(pass().tick(plus(WRITTEN, 60))).toBe(1)
    reopenPlan(temp.db, typed.id, { by: 'owner' }, '2026-11-19T13:00:00+03:30') // 09:30Z
    expect(pass().tick(at('2026-11-19T09:31:00.000Z'))).toBe(0)
    expect(open()).toEqual([typed.id])
    expect(pass().tick(at('2026-11-19T10:30:00.000Z'))).toBe(1)
    expect(closureLines(typed.id)).toEqual([['system', null, 'LAPSED'], ['owner', 'LAPSED', null], ['system', null, 'LAPSED']])
  })

  // data-integrity-reviewer's M2: «برگرداندن» on «از دست رفت» is the same act as a reopen — he made it open again.
  it('an «از دست رفت» taken back restarts it too', () => {
    const typed = plan()
    markMissed(temp.db, typed.id, { utc: '2026-11-19T08:20:00.000Z', withOffset: '2026-11-19T11:50:00+03:30' }, { by: 'owner' })
    unmarkMissed(temp.db, typed.id, '2026-11-19T14:00:00+03:30', { by: 'owner' }) // 10:30Z, past its 60 minutes
    expect(pass().tick(at('2026-11-19T10:31:00.000Z'))).toBe(0)
    expect(open()).toEqual([typed.id])
    expect(pass().tick(at('2026-11-19T11:30:00.000Z'))).toBe(1)
  })
})

describe('the holds (UX-11A2, item 14 (iv) and the reviewer’s M4; D-1037)', () => {
  it('a plan in front of him is never closed — and is, once he puts it down', () => {
    const typed = plan()
    editing.add(typed.id)
    expect(pass().tick(plus(WRITTEN, 600))).toBe(0)
    expect(open()).toEqual([typed.id])
    editing = new Set()
    expect(pass().tick(plus(WRITTEN, 601))).toBe(1)
  })

  it('held by hand: open past its minutes, closed «بسته شد» at its broker day’s end', () => {
    const typed = plan()
    expect(holdByHand(temp.db, typed.id, '2026-11-19T08:30:00.000Z')).toBe(true)
    expect(pass().tick(plus(WRITTEN, 600))).toBe(0)
    expect(pass().tick(at('2026-11-19T21:59:59.000Z'))).toBe(0)
    expect(pass().tick(at('2026-11-19T22:00:00.000Z'))).toBe(1)
    expect(getClosure(temp.db, typed.id)?.source).toBe('LAPSED')
  })

  it('closed at its day’s end while held, then reopened: it stays open by its reopen’s clock (the reviewer’s M1)', () => {
    const typed = plan()
    holdByHand(temp.db, typed.id, '2026-11-19T08:30:00.000Z')
    expect(pass().tick(at('2026-11-19T22:00:00.000Z'))).toBe(1)
    reopenPlan(temp.db, typed.id, { by: 'owner' }, '2026-11-20T09:30:00+03:30') // 06:00Z
    expect(pass().tick(at('2026-11-20T06:30:00.000Z'))).toBe(0)
    expect(open()).toEqual([typed.id])
  })

  it('released: the minutes run again from the release', () => {
    const typed = plan()
    holdByHand(temp.db, typed.id, '2026-11-19T08:30:00.000Z')
    expect(releaseHandHold(temp.db, typed.id, '2026-11-19T12:00:00.000Z')).toBe(true)
    expect(pass().tick(at('2026-11-19T12:59:00.000Z'))).toBe(0)
    expect(pass().tick(at('2026-11-19T13:00:00.000Z'))).toBe(1)
  })
})

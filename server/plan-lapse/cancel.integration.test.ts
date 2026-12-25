import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { CARD_KINDS } from '../../shared/card-kinds/index.ts'
import type { Card } from '../../shared/schemas/card.ts'
import { PlanConditionEventSchema } from '../../shared/schemas/plan-condition.ts'
import { createAccount } from '../repository/accounts.ts'
import { recordOffset } from '../repository/broker-clock-offsets.ts'
import { AS_RECORDED, listRevisions } from '../repository/card-revisions.ts'
import { CardNotEditable } from '../repository/card-refusals.ts'
import { createCard, updateCard } from '../repository/cards.ts'
import { getClosure, reopenPlan } from '../repository/plan-closures.ts'
import { addPlanConditionEvent } from '../repository/plan-condition-events.ts'
import { invalidationAsSaved, levelsSetAtOf } from '../repository/plan-levels.ts'
import { makeAccount, makeCardOfKind, testId } from '../test-support/fixtures.ts'
import { defineForEveryNewAccount, makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createLapsePass } from './pass.ts'

/**
 * **A plan's structural cancel and its own expiry, on a real journal** (PLAN-CANCEL-1A, D-1043 … D-1045): the lapse pass
 * closes a plan never placed STRUCTURAL at its touch — only the touch of the level it holds now (data-integrity-reviewer's
 * M2) — and «منقضی شد» at its own «ساعت انقضا» on the broker's clock (his answer); a reopen spends the cancel. And the
 * write path's rules for the two levels (M1): an entry moved across its structural cancel, another symbol under its
 * levels, an invalidation on the winning side — refused with a sentence; a restore writes what the file holds.
 *
 * Red-proofs, each against this file alone: `structuralTouchOf` not handed to the rule — "closed at the touch" red;
 * `ownExpiryMs` not handed — "13:00 on the broker's clock" red; (`liveTouchMs`'s own checks are `plan-lapse-cancel.test.ts`'s:
 * here the level's edit moves its moment too, so the level check alone is not what this file can tell apart); `refusePlanLevels` not called from `unbuiltIfMoved` — "the entry moved across" red; the create's
 * side rule taken out — "a new LONG's invalidation above" red; the entry put back among the structural cancel's inputs
 * (`plan-levels.ts`) — "the entry nudged after the touch" red.
 */
const LOGIN = 53_196_379
const DAY = '2026-11-20'
const WRITTEN = '2026-11-20T08:00:00.000Z' // 11:30 Tehran, 10:00 broker (UTC+2)
const TOUCH_BAR = Date.UTC(2026, 10, 20, 10, 41) / 1000 // 10:41 broker: its close, 10:42 broker, is 08:42 UTC
const BY_OWNER = { by: 'owner' } as const

let temp: TempDb
let accountId: string

beforeEach(() => {
  temp = makeTempDb()
  defineForEveryNewAccount(temp.db)
  accountId = createAccount(temp.db, makeAccount({ name: 'Alpari-Demo', mt5_account_number: LOGIN })).id
  recordOffset(temp.db, { account_id: accountId, login: LOGIN, broker_day: DAY, offset_minutes: 120, measured_at: '2026-11-20T07:00:00+03:30' })
})
afterEach(() => { temp.cleanup() })

const pass = () => createLapsePass({ db: temp.db, newId: () => testId('closure'), dealtOf: () => ({ tickets: new Set(), dealsAtMs: Date.parse('2026-11-21T00:00:00.000Z') }), report: () => undefined })

/** A Sell Limit at 3582.50, its structural cancel at 3560.00 — #P-M0ESF's. */
function plan(overrides: Partial<Card> = {}): Card {
  return createCard(temp.db, makeCardOfKind(accountId, CARD_KINDS.PLAN, {
    day: DAY, occurred_at: '2026-11-20T11:30:00+03:30', symbol: 'XAUUSD', direction: 'SHORT', entry_price_scaled: 358_250, volume_lots_hundredths: 10,
    stop_price_scaled: null, target_price_scaled: null, structural_cancel_price_scaled: 356_000, structural_cancel_reason: 'اگر قیمت بدون برگشت بریزد',
    created_at: WRITTEN, updated_at: WRITTEN, ...overrides,
  }), BY_OWNER)
}

function touched(card: Card, level = 356_000): void {
  addPlanConditionEvent(temp.db, PlanConditionEventSchema.parse({
    id: testId('event'), account_id: accountId, card_id: card.id, symbol: 'XAUUSD', side: 'SHORT', condition: 'STRUCTURAL_CANCEL', invalidation_kind: null,
    fired_time: TOUCH_BAR + 60, bar_time: TOUCH_BAR, level_scaled: level, price_scaled: level - 10, price_scale: 100, broker_offset_minutes: 120,
    broker_day: DAY, detected_at: '2026-11-20T12:13:00+03:30', cancel_when: 'LE',
  }))
}

describe('a plan never placed closes by its structural cancel’s touch', () => {
  it('closed at the touch, by its own cause, by the journal — with its line', () => {
    const card = plan()
    touched(card)
    expect(pass().tick(new Date('2026-11-20T08:45:00.000Z'))).toBe(1)
    expect(getClosure(temp.db, card.id)).toMatchObject({ source: 'STRUCTURAL', closed_at: '2026-11-20T12:12:00+03:30' })
    expect(listRevisions(temp.db, card.id)[0]).toMatchObject({ actor: 'system', changes: [{ field: 'plan_closure', from: null, to: 'STRUCTURAL' }] })
  })

  it('a touch of the level he replaced since closes nothing — the minutes do, later', () => {
    const card = plan()
    touched(card)
    updateCard(temp.db, card.id, { structural_cancel_price_scaled: 355_000 }, '2026-11-20T12:14:00+03:30', BY_OWNER)
    expect(pass().tick(new Date('2026-11-20T08:50:00.000Z'))).toBe(0)
    expect(getClosure(temp.db, card.id)).toBeNull()
  })

  it('the entry nudged after the touch, on the same side: still the touch of the level it holds — closed by it (the reviewer’s minor 1)', () => {
    const card = plan()
    touched(card)
    updateCard(temp.db, card.id, { entry_price_scaled: 358_500 }, '2026-11-20T12:14:00+03:30', BY_OWNER)
    expect(pass().tick(new Date('2026-11-20T08:50:00.000Z'))).toBe(1)
    expect(getClosure(temp.db, card.id)?.source).toBe('STRUCTURAL')
  })

  it('reopened after it: the cancel is spent — the reopen’s clock, never the touch again', () => {
    const card = plan()
    touched(card)
    pass().tick(new Date('2026-11-20T08:45:00.000Z'))
    reopenPlan(temp.db, card.id, BY_OWNER, '2026-11-20T12:20:00+03:30')
    expect(pass().tick(new Date('2026-11-20T09:00:00.000Z'))).toBe(0)
    expect(pass().tick(new Date('2026-11-20T09:51:00.000Z'))).toBe(1)
    expect(getClosure(temp.db, card.id)?.source).toBe('LAPSED')
  })
})

describe('«منقضی شد» at its own «ساعت انقضا» (his answer)', () => {
  it('13:00 on the broker’s clock: closed at 11:00 UTC, not a minute before — in place of the account’s minutes', () => {
    const card = plan({ structural_cancel_price_scaled: null, structural_cancel_reason: null, plan_expiry_broker_minute: 13 * 60 })
    expect(pass().tick(new Date('2026-11-20T10:59:00.000Z'))).toBe(0)
    expect(pass().tick(new Date('2026-11-20T11:00:00.000Z'))).toBe(1)
    expect(getClosure(temp.db, card.id)).toMatchObject({ source: 'EXPIRED', closed_at: '2026-11-20T14:30:00+03:30' })
  })
})

describe('the two levels as a write (data-integrity-reviewer’s M1)', () => {
  const at = '2026-11-20T12:30:00+03:30'

  it('the entry moved across its structural cancel is refused; the level moved with it is his', () => {
    const card = plan()
    expect(() => updateCard(temp.db, card.id, { entry_price_scaled: 355_500 }, at, BY_OWNER)).toThrow(CardNotEditable)
    expect(() => updateCard(temp.db, card.id, { entry_price_scaled: 359_000 }, at, BY_OWNER)).not.toThrow()
    expect(() => updateCard(temp.db, card.id, { entry_price_scaled: 355_500, structural_cancel_price_scaled: 354_000 }, at, BY_OWNER)).not.toThrow()
  })

  it('another symbol under a level the patch does not name is refused', () => {
    const card = plan()
    expect(() => updateCard(temp.db, card.id, { symbol: 'EURUSD' }, at, BY_OWNER)).toThrow(CardNotEditable)
  })

  it('another symbol under a second target the patch does not name is refused — a price of the old one (0096)', () => {
    const card = plan({ structural_cancel_price_scaled: null, structural_cancel_reason: null, target_price_scaled: 354_000, volume_lots_hundredths: 10, target2_price_scaled: 352_000, part1_lots_hundredths: 5 })
    expect(() => updateCard(temp.db, card.id, { symbol: 'US30' }, at, BY_OWNER)).toThrow(CardNotEditable)
    expect(() => updateCard(temp.db, card.id, { symbol: 'US30', target2_price_scaled: null, part1_lots_hundredths: null }, at, BY_OWNER)).not.toThrow()
  })

  it('an invalidation on the winning side: refused on a create and on a patch that moves it — at the entry is his structure', () => {
    expect(() => plan({ direction: 'LONG', entry_price_scaled: 358_250, structural_cancel_price_scaled: null, structural_cancel_reason: null, invalidation_kind: 'M5_CLOSE_BEYOND', invalidation_level_scaled: 359_000 }))
      .toThrow(CardNotEditable)
    const card = plan({ invalidation_kind: 'M5_CLOSE_BEYOND', invalidation_level_scaled: 358_250 })
    expect(() => updateCard(temp.db, card.id, { invalidation_level_scaled: 358_000 }, at, BY_OWNER)).toThrow(CardNotEditable)
    expect(() => updateCard(temp.db, card.id, { invalidation_level_scaled: 359_150 }, at, BY_OWNER)).not.toThrow()
  })

  it('a restore writes what the file holds, whatever side its invalidation is on', () => {
    const old = makeCardOfKind(accountId, CARD_KINDS.PLAN, { day: DAY, symbol: 'XAUUSD', direction: 'LONG', entry_price_scaled: 358_250, stop_price_scaled: null, target_price_scaled: null, invalidation_kind: 'TRADES_BEYOND', invalidation_level_scaled: 359_000 })
    expect(() => createCard(temp.db, old, AS_RECORDED)).not.toThrow()
  })

  it('each level’s moment and the invalidation as first saved are read from the history', () => {
    const card = plan({ invalidation_kind: 'M5_CLOSE_BEYOND', invalidation_level_scaled: 359_150 })
    updateCard(temp.db, card.id, { invalidation_level_scaled: 359_500 }, '2026-11-20T12:40:00+03:30', BY_OWNER)
    const set = levelsSetAtOf(temp.db, card.id)
    expect(Date.parse(set.invalidation ?? '')).toBe(Date.parse('2026-11-20T12:40:00+03:30'))
    expect(Date.parse(set.structural ?? '')).toBe(Date.parse(WRITTEN))
    expect(invalidationAsSaved(temp.db, { ...card, invalidation_level_scaled: 359_500 })).toEqual({ rule: 'M5_CLOSE_BEYOND', level_scaled: 359_150 })
  })
})

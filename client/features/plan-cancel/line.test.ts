import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { formatScaled } from '../../../shared/price.ts'
import type { ExecutorOrder } from '../../../shared/schemas/executor-order.ts'
import { LanguageContext, wordsFor } from '../../app/locale/useWords.ts'
import { draftOfPlan } from '../plan-executor/conditions.ts'
import { CancelBox } from './CancelBox.tsx'
import { cancelLineOf, mismatchOf } from './line.ts'
import { PLAN_CANCEL_WORDS } from './locale/index.ts'
import type { CancelBox as Box } from './useCancelBox.ts'

/**
 * **«لغو ساختاری» on the card and in the send dialog** (PLAN-CANCEL-1A, his items 3 and 5 and his ruling of 13:43; no DOM
 * layer, D-034): the card's one line in both languages, what a live order does not carry — only after an edit of the
 * plan — the send dialog's prefill, and the closed box's summary.
 *
 * Red-proofs, each against this file alone: `mismatchOf`'s "edited after the send" dropped — "a value he changed in the
 * send dialog" red; `draftOfPlan` offering a price in the simulator — "never the simulator's" red.
 */
const fa = wordsFor(PLAN_CANCEL_WORDS, 'fa')
const en = wordsFor(PLAN_CANCEL_WORDS, 'en')
const PLAN = { structural_cancel_price_scaled: 356_000, plan_expiry_broker_minute: 780, updated_at: '2026-11-20T09:25:00.000Z' }
const ORDER = {
  id: 'k3f9x2ab', account_id: 'a', plan_card_id: 'p', login: 96_440, status: 'PLACED', refusal: null, retcode: null, risk_minor: 5_200,
  expires_broker: '2026-11-20T13:00:00', order_ticket: 'ORDER:1', position_ticket: null, cancel_id: null, cancel_reason: null, cancel_refusal: null, cancel_retcode: null, cancel_try: null, part: null, part_of: null, doubt: null, settled_by: null, settled_at: null,
  cancel_at: null, cancel_price: '3560.00', cancel_when: 'LE', expiry_kind: null, ended_broker: null, ended_cause: null, expires_at: null, replaces: null, last_ack_n: 1,
  created_at: '2026-11-20T09:04:00.000Z', updated_at: '2026-11-20T09:04:01.000Z',
} satisfies ExecutorOrder

describe('the card’s one line', () => {
  it('the level and the broker’s time, in his words — or the time alone; nothing for neither', () => {
    expect(cancelLineOf(PLAN, 100, fa)).toBe('لغو ساختاری: لمس 3560.00 · تا 13:00 بروکر')
    expect(cancelLineOf(PLAN, 100, en)).toBe('Structural cancel: touch 3560.00 · until 13:00 broker time')
    expect(cancelLineOf({ ...PLAN, structural_cancel_price_scaled: null }, 100, fa)).toBe('ساعت انقضا: 13:00 بروکر')
    expect(cancelLineOf({ structural_cancel_price_scaled: null, plan_expiry_broker_minute: null }, 100, fa)).toBeNull()
  })
})

describe('what the live order does not carry (his item 5)', () => {
  it('a level or a time he wrote on the plan after the send: said, with the plan’s values for item 11’s dialog', () => {
    const moved = { ...PLAN, structural_cancel_price_scaled: 355_000, plan_expiry_broker_minute: 840 }
    const found = mismatchOf(moved, [ORDER], 100, fa)
    expect(found?.text).toBe('سفارش زنده این شرط پلن را ندارد: لمس 3550.00 · تا 14:00')
    expect(found?.draft).toEqual({ mode: 'until', minutes: null, until: '14:00', price: formatScaled(355_000, 100) })
  })

  it('a value he changed in the send dialog — the plan not edited after the send — is not told again; nothing live, nothing said', () => {
    const before = { ...PLAN, structural_cancel_price_scaled: 355_000, updated_at: '2026-11-20T09:00:00.000Z' }
    expect(mismatchOf(before, [ORDER], 100, fa)).toBeNull()
    expect(mismatchOf(PLAN, [ORDER], 100, fa)).toBeNull()
    expect(mismatchOf({ ...PLAN, structural_cancel_price_scaled: 355_000 }, [{ ...ORDER, status: 'REMOVED' }], 100, fa)).toBeNull()
  })
})

describe('the send dialog opens on the plan’s own conditions (his ruling of 13:43)', () => {
  it('«ساعت انقضا» as the broker clock, the level as the Bid level — never the simulator’s; empty, today’s defaults', () => {
    expect(draftOfPlan(PLAN, 100, true)).toEqual({ mode: 'until', minutes: null, until: '13:00', price: '3560.00' })
    expect(draftOfPlan(PLAN, 100, false)).toEqual({ mode: 'until', minutes: null, until: '13:00', price: '' })
    expect(draftOfPlan({ structural_cancel_price_scaled: null, plan_expiry_broker_minute: null }, 100, true)).toEqual({ mode: 'minutes', minutes: null, until: null, price: '' })
  })
})

describe('the closed box', () => {
  const box = (texts: Partial<Box['texts']>): Box => ({
    texts: { level: null, reason: '', expiry: '', invLevel: null, ...texts }, opening: { level_scaled: null, invalidation: null }, structure: null, scale: 100, set: () => undefined,
    draftValues: {}, baselineValues: {}, restore: () => undefined, columns: () => ({ structural_cancel_price_scaled: null, structural_cancel_reason: null, plan_expiry_broker_minute: null, invalidation_kind: null, invalidation_level_scaled: null }), errors: () => ({}),
  })
  const markup = (texts: Partial<Box['texts']>, language: 'fa' | 'en' = 'fa'): string =>
    renderToStaticMarkup(createElement(LanguageContext, { value: language }, createElement(CancelBox, { box: box(texts), errors: {}, direction: 'SHORT' })))

  it('closed, titled in his words, and naming what it holds — «لمس 3560.00 · تا 13:00 · ابطال: …»', () => {
    const closed = markup({ level: '3560.00', expiry: '13:00', invKind: 'M5_CLOSE_BEYOND', invLevel: '3591.50' })
    expect(closed).toContain('لغو ساختاری (اختیاری)')
    expect(closed).not.toMatch(/<details[^>]*\sopen/)
    expect(closed).toContain('لمس 3560.00 · تا 13:00 · ابطال: بسته‌شدن M5 بالای 3591.50')
    expect(markup({})).not.toContain('data-plan-cancel-holds')
  })
})

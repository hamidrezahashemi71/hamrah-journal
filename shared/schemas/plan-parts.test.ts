import { describe, expect, it } from 'vitest'

import { ExecutorOrderSchema } from './executor-order.ts'
import { CardSchema } from './card.ts'
import { hasTwoParts, secondHalfOf } from './plan-parts.ts'
import { makeCard } from '../../server/test-support/fixtures.ts'

/** PLAN-PARTS-2 (0096, D-1235): the table's rules as sentences, on the merged row — so a patch meets a sentence, never SQLite's text. */
const plan = makeCard('00000000-0000-4000-8000-000000000001', {
  kind: 'PLAN', symbol: 'XAUUSD', direction: 'LONG', entry_price_scaled: 415_000, stop_price_scaled: 414_000, target_price_scaled: 416_000, volume_lots_hundredths: 17,
  target2_price_scaled: 417_000, part1_lots_hundredths: 9,
})
const said = (over: Partial<typeof plan>): string[] => {
  const parsed = CardSchema.safeParse({ ...plan, ...over })
  return parsed.success ? [] : parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`)
}

describe('a plan of two halves', () => {
  it('the second half is the total less the first', () => {
    expect([hasTwoParts(plan), secondHalfOf(plan)]).toEqual([true, 8])
    expect(secondHalfOf({ volume_lots_hundredths: 17, part1_lots_hundredths: null })).toBeNull()
    expect(said({})).toEqual([])
    expect(said({ target2_price_scaled: null, part1_lots_hundredths: null })).toEqual([])
  })

  it.each([
    ['the side turned', { direction: 'SHORT', stop_price_scaled: 416_500 }, "target2_price_scaled: a SHORT's second target is below its first"],
    ['the first target moved onto it', { target_price_scaled: 417_000 }, "target2_price_scaled: a LONG's second target is above its first"],
    ['the first target cleared', { target_price_scaled: null }, 'target2_price_scaled: a second target needs the plan’s side and its first target'],
    ['the total cut to the first half', { volume_lots_hundredths: 9 }, 'part1_lots_hundredths: the first half is less than the plan’s total volume'],
    ['the total cleared', { volume_lots_hundredths: null }, 'part1_lots_hundredths: the first half is less than the plan’s total volume'],
    ['the target alone', { part1_lots_hundredths: null }, 'part1_lots_hundredths: a second target and the first half’s volume go together — both or neither'],
    ['the lots alone', { target2_price_scaled: null }, 'target2_price_scaled: a second target and the first half’s volume go together — both or neither'],
  ] as const)('%s is refused in words', (_name, over, sentence) => {
    expect(said(over)).toContain(sentence)
  })
})

describe('an order’s half', () => {
  const shape = (part: number | null, part_of: string | null): string[] => {
    const parsed = ExecutorOrderSchema.safeParse({
      id: 'order001', account_id: plan.account_id, plan_card_id: plan.id, login: 1, status: 'SENT', refusal: null, retcode: null, risk_minor: 1,
      expires_broker: '2026-12-26T15:00:00', order_ticket: null, position_ticket: null, cancel_id: null, cancel_reason: null, cancel_refusal: null,
      last_ack_n: 0, created_at: '2026-12-26T10:00:00.000Z', updated_at: '2026-12-26T10:00:00.000Z', part, part_of,
    })
    return parsed.success ? [] : parsed.error.issues.map((issue) => issue.path.join('.'))
  }
  it('none, the first, or the second with another as its first', () => {
    expect([shape(null, null), shape(1, null), shape(2, 'order000')]).toEqual([[], [], []])
    expect([shape(2, null), shape(1, 'order000'), shape(null, 'order000'), shape(2, 'order001'), shape(3, null)]).toEqual([['part_of'], ['part_of'], ['part_of'], ['part_of'], ['part']])
  })
})

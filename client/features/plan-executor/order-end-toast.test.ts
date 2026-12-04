import { describe, expect, it } from 'vitest'

import { ORDER_END_WORDS } from '../../../shared/live-guard/order-end-words.ts'
import type { ExecutorOrder, ExecutorStatus } from '../../../shared/schemas/executor-order.ts'
import { localDateTime } from '../../../shared/time.ts'
import { endsToToast, orderEndToastText } from './orderEndToast.ts'

/**
 * **The day page's toast for an order that ended unfilled** (ORDER-END-1 part 2, D-1138) — the window's own rule and line: an
 * order the page saw live and now ended in a way he is told of; never on the first orders a mount sees, never twice, never his
 * own cancel, never a stale end.
 */
const ENDED_MS = Date.parse('2026-12-04T11:10:54Z')
const ORDER = {
  id: 'ok5yc39q', account_id: '2f1a8e0e-a0d6-4ac3-b644-9d4e072fb803', plan_card_id: 'p1', status: 'REMOVED', doubt: null,
  cancel_reason: null, cancel_refusal: null, ended_cause: 'PRICE', cancel_price: '3564.50', cancel_when: 'GE',
  ended_broker: '2026-12-04T13:10:54', expires_broker: '2026-12-04T14:00:00', expires_at: '2026-12-04T12:00:00.000Z',
} as unknown as ExecutorOrder
const order = (over: Partial<ExecutorOrder>): ExecutorOrder => ({ ...ORDER, ...over })
const live = (status: ExecutorStatus = 'PLACED'): ReadonlyMap<string, ExecutorStatus> => new Map([[ORDER.id, status]])
const NOW = ENDED_MS + 5_000

describe('which ends are toasted', () => {
  it('an order seen live, now ended by its price condition, the journal’s cancel or its time', () => {
    expect(endsToToast(live(), [ORDER], NOW, new Set())).toEqual([ORDER])
    expect(endsToToast(live('SENT'), [order({ status: 'EXPIRED', ended_cause: null })], NOW, new Set())).toHaveLength(1)
    expect(endsToToast(live(), [order({ ended_cause: null, cancel_reason: 'GATE_R6' })], NOW, new Set())).toHaveLength(1)
  })

  it('none on the first orders a mount sees, none for one never seen live, none twice', () => {
    expect(endsToToast(null, [ORDER], NOW, new Set())).toEqual([])
    expect(endsToToast(new Map(), [ORDER], NOW, new Set())).toEqual([])
    expect(endsToToast(live('REMOVED'), [ORDER], NOW, new Set())).toEqual([])
    expect(endsToToast(live(), [ORDER], NOW, new Set([ORDER.id]))).toEqual([])
  })

  it('none for his own cancel, a doubt, or an end more than two minutes old', () => {
    expect(endsToToast(live(), [order({ ended_cause: null, cancel_reason: 'OWNER' })], NOW, new Set())).toEqual([])
    expect(endsToToast(live(), [order({ doubt: 'SEND_FAILED' })], NOW, new Set())).toEqual([])
    expect(endsToToast(live(), [ORDER], ENDED_MS + 120_001, new Set())).toEqual([])
  })
})

describe('its words — the window’s line', () => {
  it('his minute, the why, the plan’s symbol and side, its ref; a part missing left out', () => {
    const minute = localDateTime('2026-12-04T11:10:54.000Z').slice(11, 16)
    expect(orderEndToastText(ORDER, { ref: 'P-CSSP2', symbol: 'XAUUSD', direction: 'LONG' }, ORDER_END_WORDS.fa, NOW))
      .toBe(`${minute} · برداشته شد: Bid به 3564.50 رسید · XAUUSD خرید · P-CSSP2`)
    expect(orderEndToastText(order({ status: 'EXPIRED', ended_cause: null }), null, ORDER_END_WORDS.en, NOW)).toBe(`${minute} · Expired`)
  })
})

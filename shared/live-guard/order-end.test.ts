import { describe, expect, it } from 'vitest'

import { ORDER_END_FRESH_MS, orderEndMs, orderEndToTell, orderEndWhy, type OrderEndRow } from './order-end.ts'
import { ORDER_END_WORDS, orderEndWhyText } from './order-end-words.ts'

/**
 * **Whether he is told that an order of his plans ended unfilled, and why** (ORDER-END-1 part 2, D-1138; his ruling of
 * 2026-11-26 14:49; data-integrity-reviewer's M2 and m2 on the plan) — one rule for the desktop window and the day page's toast.
 * The order: sent 12:31 broker, its time 14:00 broker (UTC+2 in December — 12:00Z), removed 13:10:54 broker.
 */
const ROW: OrderEndRow = {
  id: 'ok5yc39q', account_id: '2f1a8e0e-a0d6-4ac3-b644-9d4e072fb803', status: 'REMOVED', doubt: null,
  cancel_reason: null, cancel_refusal: null, ended_cause: 'PRICE', cancel_price: '3564.50',
  ended_broker: '2026-12-04T13:10:54', expires_broker: '2026-12-04T14:00:00', expires_at: '2026-12-04T12:00:00.000Z',
}
const ENDED = Date.parse('2026-12-04T11:10:54Z')
const row = (over: Partial<OrderEndRow>): OrderEndRow => ({ ...ROW, ...over })
const fa = ORDER_END_WORDS.fa
const en = ORDER_END_WORDS.en

describe('why — and whether at all', () => {
  it('expired: told, whoever’s cancel was pending — the time ended it', () => {
    expect(orderEndWhy(row({ status: 'EXPIRED', ended_cause: null, cancel_price: null }))).toEqual({ cause: 'EXPIRED' })
    expect(orderEndWhy(row({ status: 'EXPIRED', ended_cause: null, cancel_reason: 'OWNER' }))).toEqual({ cause: 'EXPIRED' })
  })

  it('removed by its price condition: told with its level — over his cancel, refused or not yet carried out', () => {
    expect(orderEndWhy(ROW)).toEqual({ cause: 'PRICE', level: '3564.50' })
    expect(orderEndWhy(row({ cancel_reason: 'OWNER' }))).toEqual({ cause: 'PRICE', level: '3564.50' })
    expect(orderEndWhy(row({ cancel_reason: 'OWNER', cancel_refusal: 'STALE' }))).toEqual({ cause: 'PRICE', level: '3564.50' })
  })

  it('removed by the journal’s cancel: told with its reason', () => {
    for (const reason of ['PLAN_CLOSED', 'GATE_R1', 'GATE_R6', 'GATE_R29', 'GATE_R9', 'DAY_END'] as const) {
      expect(orderEndWhy(row({ ended_cause: null, cancel_reason: reason }))).toEqual({ cause: 'JOURNAL', reason })
    }
  })

  it('his own cancel: never', () => {
    expect(orderEndWhy(row({ ended_cause: null, cancel_reason: 'OWNER' }))).toBeNull()
  })

  it('a cancel that was refused, then a removal with no cause (by hand, or the broker): never — the EA cannot say who', () => {
    expect(orderEndWhy(row({ ended_cause: null, cancel_reason: 'GATE_R1', cancel_refusal: 'STALE' }))).toBeNull()
    expect(orderEndWhy(row({ ended_cause: null, cancel_reason: null }))).toBeNull()
  })

  it('a doubt (EXEC-SENT-1 speaks for it), a fill, a live or refused order: never', () => {
    expect(orderEndWhy(row({ doubt: 'SEND_FAILED' }))).toBeNull()
    expect(orderEndWhy(row({ status: 'EXPIRED', doubt: 'SEND_FAILED' }))).toBeNull()
    for (const status of ['FILLED', 'PLACED', 'SENT', 'REFUSED', 'UNSENT', 'WOULD_PLACE'] as const) expect(orderEndWhy(row({ status })), status).toBeNull()
  })
})

describe('when — the end’s own moment, and fresh', () => {
  it('is the EA’s stamp less the row’s own offset — whatever offset its send was judged at', () => {
    expect(orderEndMs(ROW)).toBe(ENDED)
    // The same end on a UTC+3 broker: its stamps an hour later, the same instant.
    expect(orderEndMs({ ended_broker: '2026-12-04T14:10:54', expires_broker: '2026-12-04T15:00:00', expires_at: '2026-12-04T12:00:00.000Z' })).toBe(ENDED)
  })

  it('a row with no end stamp, or none of its own offset (before 0078), has no moment and is never told', () => {
    expect(orderEndMs(row({ ended_broker: null }))).toBeNull()
    expect(orderEndMs(row({ expires_at: null }))).toBeNull()
    expect(orderEndToTell(row({ expires_at: null }), ENDED)).toBeNull()
  })

  it('told up to ORDER_END_FRESH_MS after its end — a catch-up never; nor an end that far ahead of the clock', () => {
    expect(orderEndToTell(ROW, ENDED + ORDER_END_FRESH_MS)).toEqual({ why: { cause: 'PRICE', level: '3564.50' }, endedMs: ENDED })
    expect(orderEndToTell(ROW, ENDED + ORDER_END_FRESH_MS + 1)).toBeNull()
    expect(orderEndToTell(ROW, ENDED - ORDER_END_FRESH_MS)).not.toBeNull()
    expect(orderEndToTell(ROW, ENDED - ORDER_END_FRESH_MS - 1)).toBeNull()
    expect(ORDER_END_FRESH_MS).toBe(120_000)
  })
})

describe('in his words', () => {
  it('the card’s approved words for each why — the price’s level without its time', () => {
    expect(orderEndWhyText({ cause: 'EXPIRED' }, fa)).toBe('منقضی شد')
    expect(orderEndWhyText({ cause: 'PRICE', level: '3564.50' }, fa)).toBe('برداشته شد: Bid به 3564.50 رسید')
    expect(orderEndWhyText({ cause: 'PRICE', level: null }, fa)).toBe('برداشته شد')
    expect(orderEndWhyText({ cause: 'JOURNAL', reason: 'PLAN_CLOSED' }, fa)).toBe('لغو شد: پلن بسته شد')
    expect(orderEndWhyText({ cause: 'JOURNAL', reason: 'DAY_END' }, en)).toBe('Cancelled: end of day')
  })

  it('a line leaves a missing part out with its «·», never "null"', () => {
    expect(fa.line(['13:10', 'منقضی شد', 'XAUUSD خرید', 'P-CSSP2'])).toBe('13:10 · منقضی شد · XAUUSD خرید · P-CSSP2')
    expect(fa.line(['13:10', 'منقضی شد', '', null])).toBe('13:10 · منقضی شد')
  })
})

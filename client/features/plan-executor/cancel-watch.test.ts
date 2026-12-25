import { describe, expect, it } from 'vitest'

import { CANCEL_ANSWER_MS, type ExecutorOrder } from '../../../shared/schemas/executor-order.ts'
import { deadlineOf, faceKeyOf, refusedNow, unansweredAt, watchedOf, whyOf } from './cancelWatch.ts'

/**
 * **What the plan's primary watches while a cancel waits** (EXEC-CANCEL-1, D-1089) — one deadline; a refusal said once, the
 * moment a mount sees it, never on a mount's own first look; no answer said for his own cancel only; nothing for an order
 * the replace dialog speaks for; why, from the heartbeat. Red-proofed against this file alone: a mount's first look taken
 * as news (a toast on every reload); the no-answer toast for E-6's silent removals; the bound at `Infinity`.
 */
const CANCEL_AT = '2026-11-23T08:56:14.441Z'
const AT = Date.parse(CANCEL_AT)
const NONE: ReadonlySet<string> = new Set()
const order = (over: Partial<ExecutorOrder> = {}): ExecutorOrder => ({
  id: 'cceprjhf', account_id: 'a', plan_card_id: 'p', login: 53_270_668, status: 'PLACED', refusal: null, retcode: null, risk_minor: 5_200,
  expires_broker: '2026-11-23T11:53:56', order_ticket: 'ORDER:405048097', position_ticket: null, cancel_id: 'dis3h3h1', cancel_reason: 'OWNER',
  cancel_refusal: null, cancel_retcode: null, cancel_try: null, part: null, part_of: null, doubt: null, settled_by: null, settled_at: null, cancel_at: CANCEL_AT, cancel_price: null, cancel_when: null, expiry_kind: null, ended_broker: null, ended_cause: null,
  expires_at: null, replaces: null, last_ack_n: 1, created_at: '2026-11-23T08:53:57.000Z', updated_at: '2026-11-23T08:56:14.441Z', ...over,
})
const refused = order({ cancel_refusal: 'SEND_FAILED', cancel_retcode: 10_031 })

describe('the one deadline', () => {
  it('is an open cancel’s moment plus CANCEL_ANSWER_MS — and nothing for any other state', () => {
    expect(deadlineOf(order())).toBe(AT + CANCEL_ANSWER_MS)
    expect(deadlineOf(refused)).toBeNull()
    expect(deadlineOf(order({ cancel_id: null, cancel_reason: null, cancel_at: null }))).toBeNull()
    expect(deadlineOf(order({ cancel_at: null }))).toBeNull() // before 0073: spent already
    expect(deadlineOf(order({ status: 'SENT', cancel_id: null, cancel_reason: null, cancel_at: null }))).toBeNull()
    expect(deadlineOf(order({ status: 'REMOVED' }))).toBeNull()
    expect(deadlineOf(null)).toBeNull()
  })
})

describe('a refusal, said once', () => {
  it('when this mount sees the cancel go from unanswered to refused', () => {
    expect(refusedNow(watchedOf(order()), watchedOf(refused), NONE)).toBe(true)
  })

  it('never on a mount’s own first look — a reload, a day switch: the line says it', () => {
    expect(refusedNow(undefined, watchedOf(refused), NONE)).toBe(false)
  })

  it('never twice: the same refusal at the next render says nothing', () => {
    expect(refusedNow(watchedOf(refused), watchedOf(refused), NONE)).toBe(false)
  })

  it('a refusal of a new cancel is news, even right after an old one was', () => {
    expect(refusedNow(watchedOf(refused), watchedOf({ ...refused, cancel_id: 'dis3h3h2' }), NONE)).toBe(true)
  })

  it('not for an order that ended meanwhile, nor one the replace dialog speaks for', () => {
    expect(refusedNow(watchedOf(order()), watchedOf({ ...refused, status: 'REMOVED' }), NONE)).toBe(false)
    expect(refusedNow(watchedOf(order()), watchedOf(refused), new Set(['cceprjhf']))).toBe(false)
  })
})

describe('no answer, said at the deadline’s read', () => {
  it('his own cancel, still placed and unanswered at the bound', () => {
    expect(unansweredAt(order(), AT + CANCEL_ANSWER_MS, NONE)).toBe(true)
    expect(unansweredAt(order(), AT + CANCEL_ANSWER_MS - 1, NONE)).toBe(false)
  })

  it('never for E-6’s or a closed plan’s cancel — their removals stay silent (2026-10-23); their face simply opens', () => {
    expect(unansweredAt(order({ cancel_reason: 'GATE_R29' }), AT + CANCEL_ANSWER_MS, NONE)).toBe(false)
    expect(unansweredAt(order({ cancel_reason: 'PLAN_CLOSED' }), AT + CANCEL_ANSWER_MS, NONE)).toBe(false)
  })

  it('never once it is answered or ended, nor for the replace dialog’s order', () => {
    expect(unansweredAt(refused, AT + CANCEL_ANSWER_MS, NONE)).toBe(false)
    expect(unansweredAt(order({ status: 'REMOVED' }), AT + CANCEL_ANSWER_MS, NONE)).toBe(false)
    expect(unansweredAt(order(), AT + CANCEL_ANSWER_MS, new Set(['cceprjhf']))).toBe(false)
    expect(unansweredAt(null, AT + CANCEL_ANSWER_MS, NONE)).toBe(false)
  })
})

describe('why, as far as the journal can see', () => {
  it('no heartbeat, or one older than 30 s: the executor is off; a fresh one: MetaTrader did not reply', () => {
    expect(whyOf(null)).toBe('off')
    expect(whyOf({ age_ms: 31_000 })).toBe('off')
    expect(whyOf({ age_ms: 5_000 })).toBe('silent')
  })
})

describe('what re-reads the day', () => {
  it('the face’s facts: the order, its status, its cancel and the cancel’s refusal', () => {
    expect(faceKeyOf(order())).not.toBe(faceKeyOf(refused))
    expect(faceKeyOf(order())).not.toBe(faceKeyOf(order({ cancel_id: 'dis3h3h2' })))
    expect(faceKeyOf(order())).toBe(faceKeyOf(order({ updated_at: '2026-11-23T08:57:00.000Z' })))
    expect(faceKeyOf(null)).toBe('')
  })
})

// Red-proofed against this file alone: `refusedNow` ignoring `last` (a journal refusal with a try to come toasted).
describe('only the last refusal of a chain is said (EXEC-CANCEL-2, D-1100: the window’s own rule)', () => {
  const journal = (over: Partial<ExecutorOrder> = {}) => order({ cancel_reason: 'PLAN_CLOSED', ...over })

  it('a journal refusal with a try to come: nothing; its last try, or a code no try can change: once', () => {
    expect(refusedNow(watchedOf(journal()), watchedOf(journal({ cancel_refusal: 'SEND_FAILED', cancel_retcode: 10_031 })), NONE)).toBe(false)
    expect(refusedNow(watchedOf(journal({ cancel_id: 'pc000004', cancel_try: 4 })), watchedOf(journal({ cancel_id: 'pc000004', cancel_try: 4, cancel_refusal: 'SEND_FAILED', cancel_retcode: 10_031 })), NONE)).toBe(true)
    expect(refusedNow(watchedOf(journal()), watchedOf(journal({ cancel_refusal: 'SEND_FAILED', cancel_retcode: 10_027 })), NONE)).toBe(true)
  })

  it('his own: unchanged — said at once, whatever the code', () => {
    expect(refusedNow(watchedOf(order()), watchedOf(refused), NONE)).toBe(true)
  })

  it('a refused try on an order since ended is not «still in MetaTrader»', () => {
    const last = { cancel_id: 'pc000004', cancel_try: 4, cancel_refusal: 'SEND_FAILED' as const, cancel_retcode: 10_031 }
    expect(refusedNow(watchedOf(journal({ cancel_id: 'pc000004', cancel_try: 4 })), watchedOf(journal({ ...last, status: 'FILLED' })), NONE)).toBe(false)
  })
})

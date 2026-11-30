import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import type { ExecutorOrder } from './schemas/executor-order.ts'
import { ENDED_GRACE_MS, exitByInstant, lapseCauseOf, lapseOf, TRIGGER_DAY_MARGIN_MS, type Dealt, type LapseFacts, type LapsePlan } from './plan-lapse.ts'

/**
 * **When an open plan closes by itself** (UX-11 item 14, his plan-mode rulings of 2026-11-19; D-1030) — one case per rule,
 * the "never with an order in MetaTrader" guard first. Red-proofs, each against this file alone: the `ownOrdersOf`
 * guard taken out — "never while an order may be in MetaTrader" red; `existed` read as any order — "a refusal is no
 * order" red; the exit-by's "after it was written" taken out — "an exit-by before" red; `bound` returning its argument —
 * "no plan outlives its day" red; the reopen's clock taken out — both reopen cases red. The holds (UX-11A2, D-1037): the
 * edit hold taken out — "never under him" red; the hand hold's day bound taken out — "to its day's end" red; the release
 * not counted as his last act — "released just now" red; the hold free to move a close earlier — "reopened after its day"
 * red (data-integrity-reviewer's M1); the release not flooring an exit-by — "past its «خروج تا»" red (m3).
 */
const WRITTEN = '2026-11-19T08:00:00.000Z' // 11:30 in Tehran
const at = (iso: string): number => Date.parse(iso)
const min = (n: number): number => n * 60_000
const DAY_END = at('2026-11-19T22:00:00.000Z') // broker midnight at UTC+2

const PLAN: LapsePlan = { created_at: WRITTEN, updated_at: WRITTEN, triggered_at: null, trigger_required: null }
const FACTS: LapseFacts = { lapseMinutes: 60, exitByMs: null, ownExpiry: null, structuralMs: null, dayEndMs: DAY_END, reopenedMs: null, held: null, releasedMs: null, holdEndMs: DAY_END }
/** A read of the day's deals naming none of these orders, made after every answer below. */
const NONE: Dealt = { tickets: new Set(), dealsAtMs: at('2026-11-20T00:00:00.000Z') }

let n = 0
function order(status: ExecutorOrder['status'], updated: string, extra: Partial<ExecutorOrder> = {}) {
  n += 1
  return {
    id: `ord${String(n).padStart(5, '0')}`, status, refusal: status === 'REFUSED' ? ('TOO_CLOSE' as const) : null, retcode: null, cancel_id: null, expires_broker: '2026-11-19T12:00:00',
    created_at: `2026-11-19T08:${String(10 + n).padStart(2, '0')}:00.000Z`, order_ticket: status === 'REFUSED' ? null : `ORDER:${String(356_967_000 + n)}`,
    updated_at: updated, doubt: null, settled_by: null, ...extra,
  }
}

describe('never while an order may be in MetaTrader', () => {
  it('live, waiting for its answer, being cancelled, of unknown outcome, or filled — no close, whatever the clock', () => {
    const cases = [
      [order('PLACED', '2026-11-19T08:20:00.000Z')],
      [order('SENT', '2026-11-19T08:20:00.000Z')],
      [order('PLACED', '2026-11-19T08:20:00.000Z', { cancel_id: 'k3f9x2ab' })],
      [order('REFUSED', '2026-11-19T08:20:00.000Z', { refusal: 'DUPLICATE_ID' })],
      [order('FILLED', '2026-11-19T08:20:00.000Z')],
      // An order the day's deals name filled, whatever its row says (D-1013, M-B).
      [order('REMOVED', '2026-11-19T08:20:00.000Z', { order_ticket: 'ORDER:777' })],
    ]
    for (const [index, orders] of cases.entries()) {
      const dealt = index === 5 ? { ...NONE, tickets: new Set(['ORDER:777']) } : NONE
      expect(lapseOf(PLAN, orders, dealt, FACTS), String(index)).toBeNull()
    }
  })
})

describe('(a) its order existed and ended, and was not sent again', () => {
  it('an expiry closes it «منقضی شد» fifteen minutes after the order’s last answer', () => {
    expect(lapseOf(PLAN, [order('EXPIRED', '2026-11-19T09:24:00.000Z')], NONE, FACTS))
      .toEqual({ at: at('2026-11-19T09:24:00.000Z') + ENDED_GRACE_MS, source: 'EXPIRED', rule: 'ended' })
  })

  it('a cancel — his, or a day rule’s — or its price closes it «بسته شد»', () => {
    expect(lapseOf(PLAN, [order('REMOVED', '2026-11-19T09:24:00.000Z', { cancel_id: 'k3f9x2ab' })], NONE, FACTS)?.source).toBe('LAPSED')
    expect(lapseOf(PLAN, [order('REMOVED', '2026-11-19T09:24:00.000Z')], NONE, FACTS)?.source).toBe('LAPSED')
  })

  it('a send after it, refused, restarts the grace — and the order that existed names the cause', () => {
    const orders = [order('EXPIRED', '2026-11-19T09:24:00.000Z'), order('REFUSED', '2026-11-19T09:31:00.000Z')]
    expect(lapseOf(PLAN, orders, NONE, FACTS)).toEqual({ at: at('2026-11-19T09:31:00.000Z') + ENDED_GRACE_MS, source: 'EXPIRED', rule: 'ended' })
  })
})

describe('(b) never placed', () => {
  it('(ii) the account’s minutes after it was written — or last edited, or triggered, whichever is latest', () => {
    expect(lapseOf(PLAN, [], NONE, FACTS)).toEqual({ at: at(WRITTEN) + min(60), source: 'LAPSED', rule: 'written' })
    expect(lapseOf(PLAN, [], NONE, { ...FACTS, lapseMinutes: 90 })?.at).toBe(at(WRITTEN) + min(90))
    expect(lapseOf({ ...PLAN, updated_at: '2026-11-19T08:40:00.000Z' }, [], NONE, FACTS)?.at).toBe(at('2026-11-19T08:40:00.000Z') + min(60))
    const triggered = { ...PLAN, trigger_required: 1 as const, triggered_at: '2026-11-19T10:05:00.000Z' }
    expect(lapseOf(triggered, [], NONE, FACTS)?.at).toBe(at('2026-11-19T10:05:00.000Z') + min(60))
  })

  it('a refusal is no order: a plan sent and refused every time is closed as one never sent — from the refusal', () => {
    expect(lapseOf(PLAN, [order('REFUSED', '2026-11-19T08:20:00.000Z')], NONE, FACTS)).toEqual({ at: at('2026-11-19T08:20:00.000Z') + min(60), source: 'LAPSED', rule: 'written' })
  })

  it('(i) at its «خروج تا» minute, when that minute comes after it was written', () => {
    const exitBy = at('2026-11-19T13:30:00.000Z')
    expect(lapseOf(PLAN, [], NONE, { ...FACTS, exitByMs: exitBy })).toEqual({ at: exitBy, source: 'LAPSED', rule: 'exit-by' })
  })

  it('an exit-by before it was written is no rule of it — the minutes are', () => {
    expect(lapseOf(PLAN, [], NONE, { ...FACTS, exitByMs: at('2026-11-19T07:00:00.000Z') })?.rule).toBe('written')
  })

  it('(iii) a prep-born plan waiting for its trigger lives to its broker day’s end − 15 — and never while that end is unknown', () => {
    const awaiting = { ...PLAN, trigger_required: 1 as const }
    expect(lapseOf(awaiting, [], NONE, FACTS)).toEqual({ at: DAY_END - TRIGGER_DAY_MARGIN_MS, source: 'LAPSED', rule: 'trigger-day' })
    expect(lapseOf(awaiting, [], NONE, { ...FACTS, dayEndMs: null })).toBeNull()
  })
})

describe('the day, and a reopen', () => {
  it('no plan outlives its day, whatever its rule', () => {
    const late = { ...PLAN, created_at: '2026-11-19T21:30:00.000Z', updated_at: '2026-11-19T21:30:00.000Z' }
    expect(lapseOf(late, [], NONE, FACTS)).toEqual({ at: DAY_END, source: 'LAPSED', rule: 'day-end' })
    expect(lapseOf(PLAN, [order('EXPIRED', '2026-11-19T21:52:00.000Z')], NONE, FACTS)).toEqual({ at: DAY_END, source: 'EXPIRED', rule: 'day-end' })
  })

  it('a reopened plan never sent lives the account’s minutes from the reopen, past its day', () => {
    const reopened = at('2026-11-20T06:00:00.000Z')
    expect(lapseOf(PLAN, [], NONE, { ...FACTS, reopenedMs: reopened })).toEqual({ at: reopened + min(60), source: 'LAPSED', rule: 'reopened' })
  })

  it('a reopened plan whose order ended gets the grace from the reopen', () => {
    const reopened = at('2026-11-19T10:00:00.000Z')
    expect(lapseOf(PLAN, [order('EXPIRED', '2026-11-19T09:24:00.000Z')], NONE, { ...FACTS, reopenedMs: reopened }))
      .toEqual({ at: reopened + ENDED_GRACE_MS, source: 'EXPIRED', rule: 'reopened' })
  })
})

// data-integrity-reviewer's M1, M3 and m1 on item 14.
describe('what is not known waits, and what he did last counts', () => {
  it('an ended order waits for a read of the day’s deals made after it — none yet, a failed one, an older one, or one of its own moment', () => {
    const expired = [order('EXPIRED', '2026-11-19T09:24:00.000Z')]
    expect(lapseOf(PLAN, expired, null, FACTS)).toBeNull()
    expect(lapseOf(PLAN, expired, { tickets: new Set(), dealsAtMs: at('2026-11-19T09:23:00.000Z') }, FACTS)).toBeNull()
    // Strictly after (DEALS-1, D-1048): the simulator's clock steps in whole minutes, so a read made before the end and
    // the end itself can carry one stamp — such a read cannot vouch for it; a millisecond later can.
    expect(lapseOf(PLAN, expired, { tickets: new Set(), dealsAtMs: at('2026-11-19T09:24:00.000Z') }, FACTS)).toBeNull()
    expect(lapseOf(PLAN, expired, { tickets: new Set(), dealsAtMs: at('2026-11-19T09:24:00.000Z') + 1 }, FACTS)?.source).toBe('EXPIRED')
    // A plan never placed needs no deals: it closes by its own clock.
    expect(lapseOf(PLAN, [], null, FACTS)).toEqual({ at: at(WRITTEN) + min(60), source: 'LAPSED', rule: 'written' })
  })

  it('after a reopen, an edit or a refused send moves the clock as it would have before', () => {
    const reopened = at('2026-11-19T10:00:00.000Z')
    const edited = { ...PLAN, updated_at: '2026-11-19T10:57:00.000Z' }
    expect(lapseOf(edited, [], NONE, { ...FACTS, reopenedMs: reopened })?.at).toBe(at('2026-11-19T10:57:00.000Z') + min(60))
    expect(lapseOf(PLAN, [order('REFUSED', '2026-11-19T08:59:00.000Z')], NONE, FACTS)?.at).toBe(at('2026-11-19T08:59:00.000Z') + min(60))
  })

  it('a plan filed on an earlier day’s tab closes at once — at its writing, never before it', () => {
    const backFiled = { ...PLAN, created_at: '2026-11-20T08:00:00.000Z', updated_at: '2026-11-20T08:00:00.000Z' }
    expect(lapseOf(backFiled, [], NONE, FACTS)).toEqual({ at: at('2026-11-20T08:00:00.000Z'), source: 'LAPSED', rule: 'day-end' })
    // A prep plan filed so too — its trigger's day long over.
    expect(lapseOf({ ...backFiled, trigger_required: 1 }, [], NONE, FACTS)).toEqual({ at: at('2026-11-20T08:00:00.000Z'), source: 'LAPSED', rule: 'trigger-day' })
  })
})

describe('the two holds (UX-11A2, item 14 (iv) and the reviewer’s M4; D-1037)', () => {
  const long = at('2026-11-19T20:00:00.000Z') // past every rule's moment below but the day's end

  it('a plan he has in front of him — editing it, or its send dialog open — is never closed under him', () => {
    expect(lapseOf(PLAN, [], NONE, { ...FACTS, held: 'edit' })).toBeNull()
    expect(lapseOf(PLAN, [order('EXPIRED', '2026-11-19T09:24:00.000Z')], NONE, { ...FACTS, held: 'edit' })).toBeNull()
    expect(lapseOf(PLAN, [], NONE, { ...FACTS, held: 'edit', dayEndMs: at(WRITTEN) })).toBeNull() // not even at its day's end
  })

  it('held by hand: open to its day’s end and never past it, then «بسته شد»', () => {
    expect(lapseOf(PLAN, [], NONE, { ...FACTS, held: 'hand' })).toEqual({ at: DAY_END, source: 'LAPSED', rule: 'held-by-hand' })
    expect(lapseOf({ ...PLAN, trigger_required: 1 }, [], NONE, { ...FACTS, held: 'hand' })?.at).toBe(DAY_END)
    expect(lapseOf(PLAN, [], NONE, { ...FACTS, held: 'hand', exitByMs: at('2026-11-19T10:00:00.000Z') })?.at).toBe(DAY_END)
    expect(lapseOf(PLAN, [order('EXPIRED', '2026-11-19T09:24:00.000Z')], NONE, { ...FACTS, held: 'hand' })).toEqual({ at: DAY_END, source: 'LAPSED', rule: 'held-by-hand' })
    // The broker's clock unknown: his local day's end bounds it — a hold never outlives its day (the reviewer's m1).
    const localEnd = at('2026-11-19T20:30:00.000Z')
    expect(lapseOf(PLAN, [], NONE, { ...FACTS, held: 'hand', dayEndMs: null, holdEndMs: localEnd })).toEqual({ at: localEnd, source: 'LAPSED', rule: 'held-by-hand' })
  })

  it('held by hand, an order of its own still comes first: live, or ended with no deals read since', () => {
    expect(lapseOf(PLAN, [order('PLACED', '2026-11-19T08:20:00.000Z')], NONE, { ...FACTS, held: 'hand' })).toBeNull()
    expect(lapseOf(PLAN, [order('REMOVED', '2026-11-19T09:24:00.000Z')], { tickets: new Set(), dealsAtMs: at('2026-11-19T09:00:00.000Z') }, { ...FACTS, held: 'hand' })).toBeNull()
  })

  it('held by hand and reopened after its day: the reopen’s clock — never the past day’s end (the reviewer’s M1)', () => {
    const reopened = at('2026-11-20T06:00:00.000Z')
    expect(lapseOf(PLAN, [], NONE, { ...FACTS, held: 'hand', reopenedMs: reopened })).toEqual({ at: reopened + min(60), source: 'LAPSED', rule: 'reopened' })
  })

  it('released past its «خروج تا»: closed at the release, never backdated to the exit-by (the reviewer’s m3)', () => {
    const released = at('2026-11-19T15:00:00.000Z')
    expect(lapseOf(PLAN, [], NONE, { ...FACTS, exitByMs: at('2026-11-19T10:00:00.000Z'), releasedMs: released })).toEqual({ at: released, source: 'LAPSED', rule: 'exit-by' })
  })

  it('released just now: the minutes run again from the release — and an ended order’s grace too', () => {
    const released = at('2026-11-19T15:10:00.000Z')
    expect(lapseOf(PLAN, [], NONE, { ...FACTS, releasedMs: released })).toEqual({ at: released + min(60), source: 'LAPSED', rule: 'written' })
    expect(lapseOf(PLAN, [order('EXPIRED', '2026-11-19T09:24:00.000Z')], NONE, { ...FACTS, releasedMs: released })?.at).toBe(released + ENDED_GRACE_MS)
  })

  it('released long ago: the rule as it was — his later acts count, and the day still binds', () => {
    const edited = { ...PLAN, updated_at: '2026-11-19T12:00:00.000Z' }
    expect(lapseOf(edited, [], NONE, { ...FACTS, releasedMs: at('2026-11-19T09:00:00.000Z') })?.at).toBe(at('2026-11-19T12:00:00.000Z') + min(60))
    expect(lapseOf(PLAN, [], NONE, { ...FACTS, releasedMs: long, lapseMinutes: 720 })).toEqual({ at: DAY_END, source: 'LAPSED', rule: 'day-end' })
  })
})

describe('«خروج تا» on his clock, and why a plan closed by itself', () => {
  const originalTz = process.env.TZ
  beforeAll(() => { process.env.TZ = 'Asia/Tehran' })
  afterAll(() => { process.env.TZ = originalTz })

  it('is the minute of the local day it was written', () => {
    expect(exitByInstant(WRITTEN, 17 * 60)).toBe(at('2026-11-19T13:30:00.000Z'))
    // Written at 01:00 in Tehran — still the previous UTC day — its exit-by is on the local day.
    expect(exitByInstant('2026-11-18T21:30:00.000Z', 9 * 60)).toBe(at('2026-11-19T05:30:00.000Z'))
    expect(exitByInstant(WRITTEN, null)).toBeNull()
  })

  it('never sent, sent and refused every time, or its order ended', () => {
    expect(lapseCauseOf([])).toBe('unsent')
    expect(lapseCauseOf([{ status: 'REFUSED' }, { status: 'UNSENT' }])).toBe('unplaced')
    expect(lapseCauseOf([{ status: 'REFUSED' }, { status: 'EXPIRED' }])).toBe('ended')
  })
})

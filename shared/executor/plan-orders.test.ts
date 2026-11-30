import { describe, expect, it } from 'vitest'

import type { ExecutorOrder } from '../schemas/executor-order.ts'
import { isNotPlaced, outcomeUnknown, ownOrdersOf } from './plan-orders.ts'

/**
 * **May this plan be sent again?** (UX-9 item 1, his ruling; D-1013) — one case per row of the send dialog's S7 table.
 * Freed only by an end answer that rules out a live order (data-integrity-reviewer S2, M1): age frees nothing, a fill
 * never. Red-proofs, this file alone: the SENT row's block taken out — the waiting case went red; DUPLICATE_ID taken as
 * an end — the unknown case went red. (HEAD's "ever" rule put back turns `executor.integration.test.ts`'s resends red.)
 */
type Row = Pick<ExecutorOrder, 'id' | 'status' | 'refusal' | 'retcode' | 'cancel_id' | 'expires_broker' | 'created_at' | 'order_ticket' | 'doubt' | 'settled_by'>
const order = (status: Row['status'], more: Partial<Row> = {}): Row => ({
  id: 'ord00001', status, refusal: null, retcode: null, cancel_id: null, expires_broker: '2026-10-12T13:00:00', created_at: '2026-10-12T09:00:00.000Z', order_ticket: null, doubt: null, settled_by: null, ...more,
})
const refused = (refusal: NonNullable<Row['refusal']>, retcode: number | null = null): Row => order('REFUSED', { refusal, retcode })
const LONG_AGO = '2026-10-11T09:00:00.000Z' // a day before: far past `LIVE_FOR_MS`

describe('a plan’s own orders', () => {
  it('never sent: ✓, nothing to say but that none is live', () => {
    expect(ownOrdersOf([])).toEqual({ pass: true, reason: { key: 'no-live' } })
  })

  it('every order ended unfilled: ✓ again, naming how the newest ended', () => {
    for (const status of ['REMOVED', 'EXPIRED', 'WOULD_PLACE', 'UNSENT'] as const) {
      expect(ownOrdersOf([order(status)])).toEqual({ pass: true, reason: { key: 'resend', last: status } })
    }
    expect(ownOrdersOf([refused('NO_SL')])).toEqual({ pass: true, reason: { key: 'resend', last: 'REFUSED' } })
    expect(ownOrdersOf([refused('SEND_FAILED', 10_006)])).toEqual({ pass: true, reason: { key: 'resend', last: 'REFUSED' } }) // the broker's REJECT
    expect(ownOrdersOf([refused('SEND_FAILED', 10_027)]).pass).toBe(true) // «Algo Trading» off in the terminal (D-761)
    const twice = [order('EXPIRED', { created_at: '2026-10-12T09:00:00.000Z' }), order('REMOVED', { created_at: '2026-10-12T10:00:00.000Z' })]
    expect(ownOrdersOf(twice).reason).toEqual({ key: 'resend', last: 'REMOVED' })
  })

  it('an order waiting for the EA’s answer: ✖ at any age', () => {
    expect(ownOrdersOf([order('SENT')]).reason).toEqual({ key: 'plan-waiting', since: '2026-10-12T09:00:00.000Z' })
    expect(ownOrdersOf([order('EXPIRED'), order('SENT', { created_at: LONG_AGO })])).toEqual({ pass: false, reason: { key: 'plan-waiting', since: LONG_AGO } })
  })

  it('an order in MetaTrader with no end answered: ✖ at any age, naming its expiry; a cancel written: ✖ until it is answered', () => {
    expect(ownOrdersOf([order('PLACED')])).toEqual({ pass: false, reason: { key: 'plan-live', expires_broker: '2026-10-12T13:00:00' } })
    expect(ownOrdersOf([order('PLACED', { created_at: LONG_AGO })]).pass).toBe(false)
    expect(ownOrdersOf([order('PLACED', { cancel_id: 'c0000001' })])).toEqual({ pass: false, reason: { key: 'plan-cancelling' } })
  })

  it('a refusal that cannot rule out a placed order: ✖ — DUPLICATE_ID, and SEND_FAILED with any code that is not a definite refusal', () => {
    // TIMEOUT, CONNECTION, none; DONE or PLACED with no ticket (the server took it); a code that passes (a retry followed — M-A).
    const unknown = [10_012, 10_031, 0, 10_009, 10_008, 10_021, 10_004].map((code) => refused('SEND_FAILED', code))
    for (const row of [refused('DUPLICATE_ID'), refused('SEND_FAILED'), ...unknown]) {
      // Which order, and what MetaTrader answered — for the words (EXEC-SENT-1); what the look found is gathered at the send.
      const doubt = { ...row, id: 'doubt001' }
      expect(ownOrdersOf([order('EXPIRED'), doubt])).toEqual({ pass: false, reason: { key: 'plan-unknown', order: 'doubt001', refusal: row.refusal, retcode: row.retcode, look: null } })
    }
  })

  it('an order the day’s deals name is filled, whatever its row says — a part fill while the EA was off (M-B)', () => {
    const removed = order('REMOVED', { order_ticket: 'ORDER:385816903' })
    expect(ownOrdersOf([removed], new Set(['ORDER:385816903']))).toEqual({ pass: false, reason: { key: 'plan-filled' } })
    expect(ownOrdersOf([removed], new Set(['ORDER:1'])).pass).toBe(true)
  })

  /**
   * **A settled doubt** (EXEC-SENT-1, D-1102): found, it is its status; settled not placed, an end of its own. Red-proof,
   * this file alone (the plan's §7.3, 14): `outcomeUnknown` without its `settled_by` — this case went red.
   */
  it('a settled doubt is not unknown: not placed is an end said as such, found reads as its status', () => {
    const doubt = refused('SEND_FAILED', 10_031)
    const decided = { ...doubt, doubt: 'SEND_FAILED', settled_by: 'OWNER' } as const
    expect(outcomeUnknown(doubt)).toBe(true)
    expect(outcomeUnknown(decided)).toBe(false)
    expect([isNotPlaced(decided), isNotPlaced(doubt)]).toEqual([true, false])
    expect(ownOrdersOf([order('EXPIRED'), { ...decided, created_at: '2026-10-12T10:00:00.000Z' }])).toEqual({ pass: true, reason: { key: 'resend', last: 'NOT_PLACED' } })
    // An older not-placed row under a newer end is that end's resend; a DUPLICATE_ID settled is the same end.
    expect(ownOrdersOf([{ ...decided, created_at: '2026-10-12T08:00:00.000Z' }, order('REMOVED')]).reason).toEqual({ key: 'resend', last: 'REMOVED' })
    expect(ownOrdersOf([{ ...refused('DUPLICATE_ID'), doubt: 'DUPLICATE_ID', settled_by: 'JOURNAL' }]).reason).toEqual({ key: 'resend', last: 'NOT_PLACED' })
    const found = { doubt: 'SEND_FAILED', settled_by: 'JOURNAL', order_ticket: 'ORDER:405771851' } as const
    expect(ownOrdersOf([order('PLACED', found)]).reason).toEqual({ key: 'plan-live', expires_broker: '2026-10-12T13:00:00' })
    expect(ownOrdersOf([order('FILLED', found)]).reason).toEqual({ key: 'plan-filled' })
    expect(ownOrdersOf([order('EXPIRED', found)]).reason).toEqual({ key: 'resend', last: 'EXPIRED' })
  })

  it('a fill, ever: ✖ — whatever ended after it', () => {
    expect(ownOrdersOf([order('FILLED'), order('REMOVED', { created_at: '2026-10-12T11:00:00.000Z' })])).toEqual({ pass: false, reason: { key: 'plan-filled' } })
  })
})

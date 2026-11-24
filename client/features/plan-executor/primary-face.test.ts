import { describe, expect, it } from 'vitest'

import { CANCEL_ANSWER_MS, type ExecutorStatus } from '../../../shared/schemas/executor-order.ts'
import { primaryFaceOf } from './primaryFace.ts'

/**
 * **An open plan's one primary, in every state** (UX-11 item 7, his ruling of 2026-11-19 13:01; UX-11A2, D-1035): ONE
 * button with two faces, never both — «متاتریدر» with no live order, «لغو سفارش» with one; «ثبت معامله» while the switch is
 * off (his plan-mode answer); «تریگر زد» in the send's slot before the stamp (D-978). Red-proofed against this file
 * alone: SENT read as no live order (the send offered beside a written order); a refused cancel still «در حال لغو»
 * (EXEC-CANCEL-1, defect b — his 2026-11-23 12:26); the bound at `Infinity`.
 */
const OPEN = { trigger_required: null, triggered_at: null } as const
const PREP = { trigger_required: 1, triggered_at: null } as const
const CANCEL_AT = '2026-11-23T08:56:14.441Z'
const AT = Date.parse(CANCEL_AT)
const order = (status: ExecutorStatus, cancelId: string | null = null, over: { cancel_at?: string | null; cancel_refusal?: 'SEND_FAILED' | 'STALE' | null } = {}) =>
  ({ id: 'k3f9x2ab', status, cancel_id: cancelId, cancel_at: cancelId === null ? null : CANCEL_AT, cancel_refusal: null, ...over })
const nowMs = AT + 1_000

describe('the switch off — the journal sends nothing', () => {
  it('«ثبت معامله» stays the primary, whatever the plan’s orders or trigger', () => {
    expect(primaryFaceOf({ enabled: false, plan: OPEN, newest: null, nowMs })).toEqual({ face: 'record' })
    expect(primaryFaceOf({ enabled: false, plan: PREP, newest: null, nowMs })).toEqual({ face: 'record' })
    expect(primaryFaceOf({ enabled: false, plan: OPEN, newest: order('PLACED'), nowMs })).toEqual({ face: 'record' })
  })
})

describe('the switch on — one button, two faces', () => {
  it('no order yet: «متاتریدر»', () => {
    expect(primaryFaceOf({ enabled: true, plan: OPEN, newest: null, nowMs })).toEqual({ face: 'send' })
  })

  it('its order placed: «لغو سفارش», pressable', () => {
    expect(primaryFaceOf({ enabled: true, plan: OPEN, newest: order('PLACED'), nowMs })).toEqual({ face: 'cancel', order: 'k3f9x2ab', state: 'ready' })
  })

  it('written and not yet answered: «لغو سفارش», shut — a cancel could overtake its PLACE (M2)', () => {
    expect(primaryFaceOf({ enabled: true, plan: OPEN, newest: order('SENT'), nowMs })).toEqual({ face: 'cancel', order: 'k3f9x2ab', state: 'waiting' })
  })

  it('a cancel written and not yet answered: «در حال لغو», shut', () => {
    expect(primaryFaceOf({ enabled: true, plan: OPEN, newest: order('PLACED', 'c0ffee01'), nowMs })).toEqual({ face: 'cancel', order: 'k3f9x2ab', state: 'cancelling' })
  })

  it.each(['REMOVED', 'EXPIRED', 'REFUSED', 'UNSENT', 'WOULD_PLACE'] as const)('its order %s: «متاتریدر» again', (status) => {
    expect(primaryFaceOf({ enabled: true, plan: OPEN, newest: order(status), nowMs })).toEqual({ face: 'send' })
  })

  it('its order filled: neither face — the plan waits for its trade to be recorded', () => {
    expect(primaryFaceOf({ enabled: true, plan: OPEN, newest: order('FILLED'), nowMs })).toEqual({ face: 'none' })
  })

  it('a prep-born plan before its stamp: «تریگر زد» in the send’s slot; once stamped, «متاتریدر»', () => {
    expect(primaryFaceOf({ enabled: true, plan: PREP, newest: null, nowMs })).toEqual({ face: 'trigger' })
    expect(primaryFaceOf({ enabled: true, plan: { ...PREP, triggered_at: '2026-11-19T08:12:30.000Z' }, newest: null, nowMs })).toEqual({ face: 'send' })
  })
})

describe('a cancel that ends without removing the order (EXEC-CANCEL-1, D-1087)', () => {
  it('refused — his 2026-11-23 12:26, retcode 10031: «لغو سفارش» open again at once, whatever the clock', () => {
    const refused = order('PLACED', 'dis3h3h1', { cancel_refusal: 'SEND_FAILED' })
    expect(primaryFaceOf({ enabled: true, plan: OPEN, newest: refused, nowMs: AT })).toEqual({ face: 'cancel', order: 'k3f9x2ab', state: 'retry' })
    expect(primaryFaceOf({ enabled: true, plan: OPEN, newest: refused, nowMs: Number.NEGATIVE_INFINITY })).toEqual({ face: 'cancel', order: 'k3f9x2ab', state: 'retry' })
  })

  it('unanswered: «در حال لغو» a millisecond before CANCEL_ANSWER_MS, «لغو سفارش» open at it', () => {
    const open = order('PLACED', 'dis3h3h1')
    expect(primaryFaceOf({ enabled: true, plan: OPEN, newest: open, nowMs: AT + CANCEL_ANSWER_MS - 1 })).toMatchObject({ state: 'cancelling' })
    expect(primaryFaceOf({ enabled: true, plan: OPEN, newest: open, nowMs: AT + CANCEL_ANSWER_MS })).toMatchObject({ state: 'retry' })
    // A cancel from before 0073 kept no moment: it is past any bound.
    expect(primaryFaceOf({ enabled: true, plan: OPEN, newest: order('PLACED', 'c0ffee01', { cancel_at: null }), nowMs: AT })).toMatchObject({ state: 'retry' })
  })

  it('a send never answered stays shut past the bound — a cancel could overtake its PLACE (M2)', () => {
    expect(primaryFaceOf({ enabled: true, plan: OPEN, newest: order('SENT'), nowMs: AT + 10 * CANCEL_ANSWER_MS })).toMatchObject({ state: 'waiting' })
  })
})

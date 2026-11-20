import { describe, expect, it } from 'vitest'

import type { ExecutorStatus } from '../../../shared/schemas/executor-order.ts'
import { primaryFaceOf } from './primaryFace.ts'

/**
 * **An open plan's one primary, in every state** (UX-11 item 7, his ruling of 2026-11-19 13:01; UX-11A2, D-1035): ONE
 * button with two faces, never both — «متاتریدر» with no live order, «لغو سفارش» with one; «ثبت معامله» while the switch is
 * off (his plan-mode answer); «تریگر زد» in the send's slot before the stamp (D-978). Red-proofed against this file
 * alone: SENT read as no live order (the send offered beside a written order).
 */
const OPEN = { trigger_required: null, triggered_at: null } as const
const PREP = { trigger_required: 1, triggered_at: null } as const
const order = (status: ExecutorStatus, cancelId: string | null = null) => ({ id: 'k3f9x2ab', status, cancel_id: cancelId })

describe('the switch off — the journal sends nothing', () => {
  it('«ثبت معامله» stays the primary, whatever the plan’s orders or trigger', () => {
    expect(primaryFaceOf({ enabled: false, plan: OPEN, newest: null })).toEqual({ face: 'record' })
    expect(primaryFaceOf({ enabled: false, plan: PREP, newest: null })).toEqual({ face: 'record' })
    expect(primaryFaceOf({ enabled: false, plan: OPEN, newest: order('PLACED') })).toEqual({ face: 'record' })
  })
})

describe('the switch on — one button, two faces', () => {
  it('no order yet: «متاتریدر»', () => {
    expect(primaryFaceOf({ enabled: true, plan: OPEN, newest: null })).toEqual({ face: 'send' })
  })

  it('its order placed: «لغو سفارش», pressable', () => {
    expect(primaryFaceOf({ enabled: true, plan: OPEN, newest: order('PLACED') })).toEqual({ face: 'cancel', order: 'k3f9x2ab', state: 'ready' })
  })

  it('written and not yet answered: «لغو سفارش», shut — a cancel could overtake its PLACE (M2)', () => {
    expect(primaryFaceOf({ enabled: true, plan: OPEN, newest: order('SENT') })).toEqual({ face: 'cancel', order: 'k3f9x2ab', state: 'waiting' })
  })

  it('a cancel written and not yet answered: «در حال لغو», shut', () => {
    expect(primaryFaceOf({ enabled: true, plan: OPEN, newest: order('PLACED', 'c0ffee01') })).toEqual({ face: 'cancel', order: 'k3f9x2ab', state: 'cancelling' })
  })

  it.each(['REMOVED', 'EXPIRED', 'REFUSED', 'UNSENT', 'WOULD_PLACE'] as const)('its order %s: «متاتریدر» again', (status) => {
    expect(primaryFaceOf({ enabled: true, plan: OPEN, newest: order(status) })).toEqual({ face: 'send' })
  })

  it('its order filled: neither face — the plan waits for its trade to be recorded', () => {
    expect(primaryFaceOf({ enabled: true, plan: OPEN, newest: order('FILLED') })).toEqual({ face: 'none' })
  })

  it('a prep-born plan before its stamp: «تریگر زد» in the send’s slot; once stamped, «متاتریدر»', () => {
    expect(primaryFaceOf({ enabled: true, plan: PREP, newest: null })).toEqual({ face: 'trigger' })
    expect(primaryFaceOf({ enabled: true, plan: { ...PREP, triggered_at: '2026-11-19T08:12:30.000Z' }, newest: null })).toEqual({ face: 'send' })
  })
})

import { describe, expect, it } from 'vitest'

import type { ExecutorStatus } from '../schemas/executor-order.ts'
import { replaceStepOf } from './replace-step.ts'

/**
 * **What a change of conditions does after its cancel** (UX-11 item 11, D-1036): sent again only once the order is gone
 * and a deals read made after its end names none of it; never after a fill; nothing on a refused cancel. Red-proofed
 * against this file alone: the deals read's age not looked at (a part fill hidden by a read from before the end); FILLED
 * read as an end that frees the plan.
 */
const ENDED_AT = '2026-11-19T10:20:04.000Z'
const order = (status: ExecutorStatus, over: { cancel_refusal?: 'STALE' | null } = {}) =>
  ({ status, cancel_refusal: null, order_ticket: 'ORDER:385816903', updated_at: ENDED_AT, ...over })
const read = (dealsAtMs: number, tickets: readonly string[] = []) => ({ tickets: new Set(tickets), dealsAtMs })
const AFTER = Date.parse(ENDED_AT) + 1_000
const BEFORE = Date.parse(ENDED_AT) - 1_000

describe('after his cancel', () => {
  it('still placed: wait for the EA’s answer', () => {
    expect(replaceStepOf(order('PLACED'), read(AFTER))).toEqual({ step: 'wait' })
  })

  it('removed, and a deals read after its end names none of it: send again', () => {
    expect(replaceStepOf(order('REMOVED'), read(AFTER))).toEqual({ step: 'send' })
  })

  it('expired meanwhile: its time ran out — the plan has no order either, so send again', () => {
    expect(replaceStepOf(order('EXPIRED'), read(AFTER))).toEqual({ step: 'send' })
  })

  it('removed, but no read of the deals since its end, or none at all: wait for one — never sent on a guess (D-718)', () => {
    expect(replaceStepOf(order('REMOVED'), read(BEFORE))).toEqual({ step: 'wait-read' })
    expect(replaceStepOf(order('REMOVED'), read(Date.parse(ENDED_AT)))).toEqual({ step: 'wait-read' })
    expect(replaceStepOf(order('REMOVED'), null)).toEqual({ step: 'wait-read' })
  })

  it('filled, or a deal names it — whatever its row says: never sent again', () => {
    expect(replaceStepOf(order('FILLED'), read(AFTER))).toEqual({ step: 'filled' })
    expect(replaceStepOf(order('REMOVED'), read(AFTER, ['ORDER:385816903']))).toEqual({ step: 'filled' })
    expect(replaceStepOf(order('PLACED'), read(BEFORE, ['ORDER:385816903']))).toEqual({ step: 'filled' })
  })

  it('the cancel refused: the order stands; nothing sent', () => {
    expect(replaceStepOf(order('PLACED', { cancel_refusal: 'STALE' }), read(AFTER))).toEqual({ step: 'cancel-refused', code: 'STALE' })
  })

  it('the cancel refused, but its time ran out meanwhile: it is gone — judged as any end (the reviewer’s m4)', () => {
    expect(replaceStepOf(order('EXPIRED', { cancel_refusal: 'STALE' }), read(AFTER))).toEqual({ step: 'send' })
  })

  it('an answer the EA never gives after a placement is not read as an end', () => {
    expect(replaceStepOf(order('REFUSED'), read(AFTER))).toEqual({ step: 'stop' })
  })
})

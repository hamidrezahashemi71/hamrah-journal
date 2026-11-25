import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { DAY_CHANGED } from '../../app/dayChanged.ts'
import { cancelOrder } from './api.ts'

/**
 * **His «لغو سفارش» refused (409) is its own answer, and the day is read again** (EXEC-CANCEL-2, the plan's §2.5; ≤ 20
 * lines, no new state): a folded card's face can lag a journal try in flight, so the press meets an open cancel — the
 * toast's words are §151 string 3, and the face catches up at once. A cancel written announces the day as before; any
 * other refusal is thrown, as before, and announces nothing. Red-proofed against this file alone: the 409 read through
 * `unwrap` (thrown «… (409)», no re-read).
 */
let announced: number
let status: number

beforeEach(() => {
  announced = 0
  const bus = new EventTarget()
  bus.addEventListener(DAY_CHANGED, () => { announced += 1 })
  vi.stubGlobal('window', bus)
  vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(status === 201 ? '{}' : JSON.stringify(status === 409 ? { refused: 'not-live' } : { error: 'boom' }), { status, headers: { 'Content-Type': 'application/json' } }))))
})
afterEach(() => { vi.unstubAllGlobals() })

describe('his press, answered', () => {
  it('409: not now — and the day read again', async () => {
    status = 409
    await expect(cancelOrder('k3f9x2ab')).resolves.toBe('not-now')
    expect(announced).toBe(1)
  })

  it('201: cancelled — the day read again, as before', async () => {
    status = 201
    await expect(cancelOrder('k3f9x2ab')).resolves.toBe('cancelled')
    expect(announced).toBe(1)
  })

  it('any other refusal: thrown with the server’s sentence, nothing announced', async () => {
    status = 500
    await expect(cancelOrder('k3f9x2ab')).rejects.toThrow('boom')
    expect(announced).toBe(0)
  })
})

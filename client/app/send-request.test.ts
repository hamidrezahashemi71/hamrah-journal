import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { isSendRequested, requestSend, SEND_REQUEST_MS, takeSendRequest } from './sendRequest.ts'

/**
 * **The one request that opens the send dialog for a new plan** (FAST-PLAN-1, D-1211). Red-proofed against this file alone: a
 * request taken twice; one taken by another card; a lapse said after it was taken; a replaced request that still lapses.
 */
beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.advanceTimersByTime(SEND_REQUEST_MS); vi.useRealTimers() })

describe('the send request', () => {
  it('is its own card’s, and taken once — a card drawn twice opens one dialog', () => {
    const lapsed = vi.fn()
    requestSend('plan-1', lapsed)
    expect(isSendRequested('plan-1')).toBe(true)
    expect(isSendRequested('plan-2')).toBe(false)
    expect(takeSendRequest('plan-2')).toBe(false)
    expect(takeSendRequest('plan-1')).toBe(true)
    expect(takeSendRequest('plan-1')).toBe(false)
    expect(isSendRequested('plan-1')).toBe(false)
    vi.advanceTimersByTime(SEND_REQUEST_MS * 2)
    expect(lapsed).not.toHaveBeenCalled()
  })

  it('lapses once when nothing takes it, and is gone — no dialog opens by itself minutes later', () => {
    const lapsed = vi.fn()
    requestSend('plan-1', lapsed)
    vi.advanceTimersByTime(SEND_REQUEST_MS - 1)
    expect(lapsed).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(lapsed).toHaveBeenCalledTimes(1)
    expect(takeSendRequest('plan-1')).toBe(false)
    vi.advanceTimersByTime(SEND_REQUEST_MS * 2)
    expect(lapsed).toHaveBeenCalledTimes(1)
  })

  it('a newer request replaces an older one, which then says nothing', () => {
    const first = vi.fn()
    const second = vi.fn()
    requestSend('plan-1', first)
    vi.advanceTimersByTime(SEND_REQUEST_MS / 2)
    requestSend('plan-2', second)
    expect(takeSendRequest('plan-1')).toBe(false)
    vi.advanceTimersByTime(SEND_REQUEST_MS / 2)
    expect(first).not.toHaveBeenCalled()
    expect(second).not.toHaveBeenCalled()
    vi.advanceTimersByTime(SEND_REQUEST_MS / 2)
    expect(first).not.toHaveBeenCalled()
    expect(second).toHaveBeenCalledTimes(1)
  })
})

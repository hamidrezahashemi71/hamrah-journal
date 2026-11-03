import { describe, expect, it } from 'vitest'

import { BUSY_LAPSE_MS, busyUntilAfter, QUIET_AFTER_MS, rotationHeld } from './hold.ts'
import { FIRST_GAP_MINUTES, gapMinutes, NEXT_GAP_MINUTES, rotationDueAtMs } from './rotation.ts'

/**
 * **When the rotation may speak** (MENTOR-1B; SMB7 item 2; the owner's override and rulings R4, 2026-11-03) — its seeded
 * schedule and the order-entry hold that keeps the window out of the seconds he is entering an order.
 */
const MINUTE = 60_000
const T0 = Date.parse('2026-10-20T09:30:00+03:30')

describe('the rotation’s schedule (R4)', () => {
  it('is silent before his first open of the journal that broker day', () => {
    expect(rotationDueAtMs({ accountId: 'a', brokerDay: '2026-10-20', firstLookAtMs: null, shownToday: 0, lastShownAtMs: null })).toBeNull()
  })

  it('comes 5–30 minutes after the first open, then 45–120 after each one', () => {
    const first = rotationDueAtMs({ accountId: 'a', brokerDay: '2026-10-20', firstLookAtMs: T0, shownToday: 0, lastShownAtMs: null }) ?? 0
    expect((first - T0) / MINUTE).toBeGreaterThanOrEqual(FIRST_GAP_MINUTES.from)
    expect((first - T0) / MINUTE).toBeLessThanOrEqual(FIRST_GAP_MINUTES.to)
    const next = rotationDueAtMs({ accountId: 'a', brokerDay: '2026-10-20', firstLookAtMs: T0, shownToday: 1, lastShownAtMs: first }) ?? 0
    expect((next - first) / MINUTE).toBeGreaterThanOrEqual(NEXT_GAP_MINUTES.from)
    expect((next - first) / MINUTE).toBeLessThanOrEqual(NEXT_GAP_MINUTES.to)
  })

  it('draws every gap within its range over many days and accounts, and spreads them', () => {
    const seen = new Set<number>()
    for (let day = 1; day <= 28; day += 1) {
      for (const account of ['a', 'b', 'c']) {
        for (let n = 0; n < 4; n += 1) {
          const gap = gapMinutes(account, `2026-10-${String(day).padStart(2, '0')}`, n)
          const range = n === 0 ? FIRST_GAP_MINUTES : NEXT_GAP_MINUTES
          expect(gap).toBeGreaterThanOrEqual(range.from)
          expect(gap).toBeLessThanOrEqual(range.to)
          if (n > 0) seen.add(gap)
        }
      }
    }
    expect(seen.size).toBeGreaterThan(30)
  })

  it('is the same schedule after a restart — a function of the account, the day and the count', () => {
    expect(gapMinutes('a', '2026-10-20', 2)).toBe(gapMinutes('a', '2026-10-20', 2))
    expect([1, 2, 3].map((n) => gapMinutes('a', '2026-10-20', n))).not.toEqual([1, 2, 3].map((n) => gapMinutes('a', '2026-10-21', n)))
  })
})

describe('never during the seconds of order entry (the override; DS S5)', () => {
  it('holds while the page says a dialog is open, and a minute after it closes', () => {
    const busy = busyUntilAfter({ busy: true }, false, null, T0)
    expect(rotationHeld({ busyUntilMs: busy, positionsChangedAtMs: null }, T0 + 10_000)).toBe(true)
    const closed = busyUntilAfter({ busy: false }, true, busy, T0 + 15_000)
    expect(rotationHeld({ busyUntilMs: closed, positionsChangedAtMs: null }, T0 + 15_000 + QUIET_AFTER_MS - 1)).toBe(true)
    expect(rotationHeld({ busyUntilMs: closed, positionsChangedAtMs: null }, T0 + 15_000 + QUIET_AFTER_MS)).toBe(false)
  })

  it('lets a busy page that went quiet lapse — a closed tab does not hold the window forever', () => {
    const busy = busyUntilAfter({ busy: true }, false, null, T0)
    expect(rotationHeld({ busyUntilMs: busy, positionsChangedAtMs: null }, T0 + BUSY_LAPSE_MS)).toBe(false)
  })

  it('a page that was not busy saying so changes nothing', () => {
    expect(busyUntilAfter({ busy: false }, false, null, T0)).toBeNull()
    expect(busyUntilAfter({ busy: false }, false, T0 + 5_000, T0)).toBe(T0 + 5_000)
  })

  it('holds a minute after the count of open positions changes — an order filled or closed in MetaTrader', () => {
    expect(rotationHeld({ busyUntilMs: null, positionsChangedAtMs: T0 }, T0 + QUIET_AFTER_MS - 1)).toBe(true)
    expect(rotationHeld({ busyUntilMs: null, positionsChangedAtMs: T0 }, T0 + QUIET_AFTER_MS)).toBe(false)
    expect(rotationHeld({ busyUntilMs: null, positionsChangedAtMs: null }, T0)).toBe(false)
  })
})

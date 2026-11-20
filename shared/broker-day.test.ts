import { describe, expect, it } from 'vitest'

import { brokerStampIso, brokerUnixOfStamp } from './broker-clock.ts'
import { brokerNowUnix, utcOfBrokerUnix } from './broker-day.ts'

/**
 * **A broker time back to the instant it is** (UX-11A2, 0078; data-integrity-reviewer's M3): `utcOfBrokerUnix` is
 * `brokerNowUnix`'s inverse — the one conversion an order's own end (`expires_at`) is written with, from the same
 * `expires_broker` and the same offset its send was judged with. A flipped sign would put the end 2 × offset away, and
 * from item 6 that end decides R9's sum, E-6's removals, the account's delete and a restore. Red-proofed by flipping it.
 */
describe('utcOfBrokerUnix', () => {
  it.each([
    ['Alpari in winter, UTC+2', 120, '2026-11-19T15:30:00', '2026-11-19T13:30:00.000Z'],
    ['FeneFX in summer, UTC+3', 180, '2026-07-01T00:10:00', '2026-06-30T21:10:00.000Z'],
    ['a half-hour offset, UTC+3:30', 210, '2026-11-19T12:00:00', '2026-11-19T08:30:00.000Z'],
    ['west of UTC, UTC−5', -300, '2026-11-19T20:00:00', '2026-11-20T01:00:00.000Z'],
  ] as const)('%s', (_name, offset, broker, utc) => {
    expect(utcOfBrokerUnix(brokerUnixOfStamp(broker), offset)).toBe(utc)
  })

  it('is brokerNowUnix’s inverse, to the second', () => {
    const now = new Date('2026-11-19T19:24:37.000Z')
    for (const offset of [-300, 0, 120, 180, 210]) {
      expect(utcOfBrokerUnix(brokerNowUnix(now, offset), offset)).toBe(now.toISOString())
      expect(brokerStampIso(brokerNowUnix(new Date(utcOfBrokerUnix(brokerUnixOfStamp('2026-11-19T23:45:00'), offset)), offset))).toBe('2026-11-19T23:45:00')
    }
  })
})

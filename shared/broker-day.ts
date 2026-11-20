import { brokerStampIso } from './broker-clock.ts'

/**
 * **The broker's day — its one definition** (5L-A, D-389; owner's ruling 2026-10-10: the trading day starts at broker
 * midnight, as a prop firm counts it). Pure.
 *
 * A broker time is whole seconds on the broker's own clock, encoded the way MetaTrader encodes it: seconds since the
 * epoch **as if that wall clock were UTC**. So its calendar day is read with UTC arithmetic and no offset — going
 * through local time here would shift every boundary by this machine's zone.
 *
 * Only `brokerNowUnix` needs an offset, because only "now" starts on his clock.
 */

export const DAY_SECONDS = 24 * 60 * 60

/** The broker's midnight that begins the broker day named `YYYY-MM-DD`. */
export function brokerMidnight(day: string): number {
  const [year = 0, month = 0, date = 0] = day.split('-').map(Number)
  return Date.UTC(year, month - 1, date) / 1000
}

/** The broker's calendar day a broker time falls on. */
export function brokerDayOfUnix(brokerTimeUnix: number): string {
  const [day = ''] = brokerStampIso(brokerTimeUnix).split('T')
  return day
}

/** The broker's midnight at or before a broker time: the start of the day it is in. */
export function brokerDayStart(brokerTimeUnix: number): number {
  return brokerTimeUnix - (((brokerTimeUnix % DAY_SECONDS) + DAY_SECONDS) % DAY_SECONDS)
}

/** Now on the broker's clock: the host's instant, moved by the broker's offset from UTC. */
export function brokerNowUnix(now: Date, brokerOffsetMinutes: number): number {
  return Math.floor(now.getTime() / 1000) + brokerOffsetMinutes * 60
}

/** `brokerNowUnix`'s inverse: a broker time, read with that offset, as the UTC instant it is (`…Z`). */
export function utcOfBrokerUnix(brokerTimeUnix: number, brokerOffsetMinutes: number): string {
  return new Date((brokerTimeUnix - brokerOffsetMinutes * 60) * 1000).toISOString()
}

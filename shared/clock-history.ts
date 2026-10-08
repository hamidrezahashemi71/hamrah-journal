import { brokerStampIso } from './broker-clock.ts'

/**
 * **Which broker offset a stamp was written under** (owner's ruling, day 23B-3; D-348). Pure.
 *
 * Until now every deal was placed with the offset measured at the read (D-343's "Known"). That is right only while
 * the broker's clock never moves — and Alpari's is expected to go from +03:00 to +02:00 on 2026-10-25. A deal of 10-23
 * read on 10-27 would then be placed an hour off, and one near midnight on the wrong day. So the offset is chosen
 * **by the stamp's own date**, from the measurements kept since (`broker_clock_offsets`):
 *
 * - **the latest measurement on or before the stamp's broker date** is the offset valid on that date;
 * - **before the first measurement**, the earliest known offset is used and the answer is `assumed`;
 * - **in a gap between two measurements that disagree**, the earlier one is used and the answer is `assumed` — the
 *   change happened somewhere in it, and nothing here can say where (owner's ruling, 2026-10-08). A date with a
 *   measurement of its own is not in a gap. A date between two measurements that agree is not assumed;
 * - a broker date measured with **two** offsets (the day itself changed) is `assumed`, with the first measured.
 *
 * Looked up by the **broker's** date — the digits of the stamp itself — so the choice never depends on the offset it is
 * choosing. The history and today's reading are one list: today's is simply the latest measurement.
 *
 * This decides; it moves nothing. A card already written is never re-dated (owner's ruling): the row it came from
 * carries the offset it was placed with, in the difference between its broker stamp and its instant.
 */

export interface Measurement {
  /** The broker's calendar day the offset was measured on. */
  readonly broker_day: string
  readonly offset_minutes: number
}

export interface ChosenOffset {
  readonly offset_minutes: number
  /** True when no measurement can vouch for this date — the row says "clock assumed". */
  readonly assumed: boolean
}

/**
 * `measurements` in the order they were taken (the repository's `broker_day, measured_at`) with today's reading last;
 * at least one, since a sync refuses outright without today's (D-321).
 */
export function offsetFor(brokerTimeUnix: number, measurements: readonly [Measurement, ...Measurement[]]): ChosenOffset {
  const [date = ''] = brokerStampIso(brokerTimeUnix).split('T')
  // Stable: two measurements of one day keep the order they were taken in.
  const ordered = [...measurements].sort((a, b) => a.broker_day.localeCompare(b.broker_day))
  const first = ordered[0] as Measurement

  const onOrBefore = ordered.filter((one) => one.broker_day <= date)
  const latest = onOrBefore.at(-1)
  if (latest === undefined) return { offset_minutes: first.offset_minutes, assumed: true }

  const sameDay = onOrBefore.filter((one) => one.broker_day === latest.broker_day)
  const chosen = sameDay[0] as Measurement
  if (new Set(sameDay.map((one) => one.offset_minutes)).size > 1) return { offset_minutes: chosen.offset_minutes, assumed: true }
  if (latest.broker_day === date) return { offset_minutes: chosen.offset_minutes, assumed: false }

  const next = ordered.find((one) => one.broker_day > date)
  return { offset_minutes: chosen.offset_minutes, assumed: next !== undefined && next.offset_minutes !== chosen.offset_minutes }
}

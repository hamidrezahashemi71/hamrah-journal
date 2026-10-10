import { brokerStampIso, occurredAtFor } from './broker-clock.ts'
import { localDay } from './time.ts'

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
 * - a broker date measured with **two** offsets (the day itself changed) is `assumed`, with the first measured;
 * - **the dates after such a day take the later offset** — the one in force when it ended (owner's ruling, 2026-10-10).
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
  if (latest.broker_day === date) {
    const chosen = sameDay[0] as Measurement
    return { offset_minutes: chosen.offset_minutes, assumed: new Set(sameDay.map((one) => one.offset_minutes)).size > 1 }
  }

  // A later date: the last taken, which is the offset in force when that day ended.
  const next = ordered.find((one) => one.broker_day > date)
  return { offset_minutes: latest.offset_minutes, assumed: next !== undefined && next.offset_minutes !== latest.offset_minutes }
}

/** A broker stamp placed in his time: the instant, the local day it is filed on, and whether the offset was assumed. */
export interface Placement {
  readonly instant: string
  readonly day: string
  readonly offset_minutes: number
  readonly assumed: boolean
}

/**
 * **Where a broker stamp lands** (day 23B-4): the offset valid on its date (`offsetFor`), the instant that gives, and his
 * local day of that instant — the one day a synced card is filed on. Every sync row and the reconciliation's opening
 * deposits are placed through this, so no two of them can place one stamp differently.
 */
export function placeStamp(brokerTimeUnix: number, measurements: readonly [Measurement, ...Measurement[]]): Placement {
  const { offset_minutes, assumed } = offsetFor(brokerTimeUnix, measurements)
  const instant = occurredAtFor(brokerTimeUnix, offset_minutes)
  return { instant, day: localDay(new Date(Date.parse(instant))), offset_minutes, assumed }
}

/**
 * **The history a read places by: the kept measurements, then the one this read just took** (23B-4). Today's is always
 * last, so it is the latest measurement whether or not the route stored it first — and a sync never places by a history
 * that lacks the reading it was refused without (D-321).
 */
export function withReading(kept: readonly Measurement[], reading: Measurement): [Measurement, ...Measurement[]] {
  const [first = reading, ...rest] = [...kept, reading]
  return [first, ...rest]
}

/**
 * **What a read places its stamps by** (D-380, owner's ruling 2026-10-10, superseding D-321 where a history exists).
 * `storedFrom` is the stored measurement used because this read could not measure the clock — the market is closed
 * on a weekend, so no quote moves — and every placement through it is "clock assumed".
 */
export interface ClockBasis {
  readonly history: readonly [Measurement, ...Measurement[]]
  readonly storedFrom: Measurement | null
}

/**
 * - **This read measured the clock:** the kept history with its reading last (`withReading`), as before.
 * - **It could not, and a measurement is stored for this login:** the kept history alone; `storedFrom` is the latest
 *   (`kept` is in the repository's order — broker day, then the order they were taken). Placement is still D-348's,
 *   so any date after that measurement takes its offset.
 * - **It could not, and none is stored:** null — the caller refuses, as D-321 did. Nothing is ever guessed from nothing.
 */
export function clockBasis(kept: readonly Measurement[], reading: Measurement | null): ClockBasis | null {
  if (reading !== null) return { history: withReading(kept, reading), storedFrom: null }
  const [first, ...rest] = kept
  if (first === undefined) return null
  const history: [Measurement, ...Measurement[]] = [first, ...rest]
  /**
   * **The label names the offset placement uses** (`data-integrity-reviewer`, D-380): the latest broker day by its date,
   * and the offset `offsetFor` gives a stamp after it — the later one when that day was measured with two (the clock
   * changed that day). Asked of `offsetFor` rather than read off the last row, so the label can never name an offset the
   * placement does not use. Only the day and the offset: a repository row also carries its account and login, which a
   * proposal has no business holding.
   */
  const latestDay = history.map((one) => one.broker_day).sort().at(-1) ?? first.broker_day
  const dayAfter = Date.parse(`${latestDay}T12:00:00Z`) / 1000 + 86_400
  return { history, storedFrom: { broker_day: latestDay, offset_minutes: offsetFor(dayAfter, history).offset_minutes } }
}

/** `placeStamp` by a basis: on a stored measurement, **every** placement is assumed (the owner's "every row"). */
export function placeBy(basis: ClockBasis, brokerTimeUnix: number): Placement {
  const placement = placeStamp(brokerTimeUnix, basis.history)
  return basis.storedFrom === null ? placement : { ...placement, assumed: true }
}

/** `offsetFor` by a basis, the same way — for the fill panel, which hands the offset to the form. */
export function offsetBy(basis: ClockBasis, brokerTimeUnix: number): ChosenOffset {
  const chosen = offsetFor(brokerTimeUnix, basis.history)
  return basis.storedFrom === null ? chosen : { ...chosen, assumed: true }
}

/** A kept measurement as the notice reads it: its day, its offset, and whether he has dismissed it. */
export interface NoticeableMeasurement extends Measurement {
  readonly noticed_at: string | null
}

/** One change of the broker's offset he has not been told about yet. */
export interface ClockChange {
  readonly broker_day: string
  readonly from_minutes: number
  readonly to_minutes: number
}

/**
 * **Every change of offset he has not dismissed** (the one-time notice, owner's ruling; day 23B-4). A measurement is a
 * change when its offset differs from the one taken before it — in `measurements`' own order, which is the repository's
 * `broker_day, measured_at`. The very first measurement is no change: nothing moved. A change he dismissed
 * (`noticed_at`) is never offered again.
 */
export function clockChanges(measurements: readonly NoticeableMeasurement[]): ClockChange[] {
  return measurements.flatMap((one, index): ClockChange[] => {
    const before = measurements[index - 1]
    if (before === undefined || before.offset_minutes === one.offset_minutes || one.noticed_at !== null) return []
    return [{ broker_day: one.broker_day, from_minutes: before.offset_minutes, to_minutes: one.offset_minutes }]
  })
}

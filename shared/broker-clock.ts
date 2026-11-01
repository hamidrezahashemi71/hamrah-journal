import type { ClockSample, ClockSamples } from './schemas/deal.ts'
import { nowIsoWithOffset } from './time.ts'

/**
 * **The broker's clock, MEASURED — never configured** (`PHASE2_MT5_FILL_SPEC.md` §5, §16, owner's
 * ruling, day 21).
 *
 * Pure: no clock of its own, no SQL, no `fs`. Everything here is arithmetic on two readings the
 * connector took side by side, and every expected value in its test was worked out by hand.
 *
 * ## Why this file exists at all, and why it refuses rather than guesses
 *
 * MetaTrader stamps a deal with the **broker's** wall clock, encoded as if that clock were UTC. Alpari's
 * server is neither Tehran nor UTC. Treating the stamp as either puts a trade at the wrong time, and §5
 * calls that the fourth instance of a defect class this project has already committed three times —
 * each time invisible in the UI, each time mis-numbering something.
 *
 * §5's own reference implementation **hardcoded `Europe/Athens`** and derived the offset from that zone's
 * rules, which is configuration wearing a measurement's name (the 2026-09-17 correction). The reason
 * that is not a small sin has a date on it: the European clocks go back on **2026-10-25**, and a
 * configured or cached offset is silently an hour wrong from that morning onwards.
 *
 * ## What is measured, and what each check is for
 *
 * The connector reports, for each symbol it read, that symbol's last-quote time beside the host clock as
 * it stood at that call — plus one later re-read. Neither number means anything alone: the difference is
 * *the offset minus however stale the quote is*. So:
 *
 * | check | what it catches |
 * |---|---|
 * | the re-read's quote has moved | a closed market or a daily break. With a quote time measured in whole seconds this is the **only** direct bound on staleness, and without it a market closed for very nearly a multiple of a quarter of an hour reads as a plausible offset |
 * | `|offset| ≤ 14 h` | a weekend. Friday's close is ~49 h stale, which lands far outside any real zone |
 * | the residual is ≤ 60 s off a whole quarter-hour | a quote a few minutes old, and a host clock a few minutes wrong. Every real broker offset is a whole quarter of an hour |
 * | every symbol agrees | a reading that was wrong for one symbol only. Free, because the deals read already asks each symbol for its scale |
 *
 * **What it cannot see, said plainly.** A host clock wrong by *exactly* a multiple of fifteen minutes
 * would move every converted instant by that multiple and pass every check here. Nothing in this file
 * can catch that — the host clock is the only reference there is — and Windows' own time service is what
 * stands between him and it. Measured on his machine 2026-10-06: the residual was under two seconds.
 *
 * **What it CAN see, which a review asked about.** Only the re-read symbol's quote is watched moving, so
 * what bounds the *others* is the residual and the agreement check together: a symbol stale by `S`
 * implies `offset - S`, which agrees with the live reading only while `S < 450 s` and passes the residual
 * only while `S ≤ 60 s`. Under a minute stale rounds to the same quarter-hour and cannot move the answer;
 * anything staler either disagrees or busts the residual. There is no staleness both large enough to
 * matter and small enough to pass, and the table in the test is the arithmetic (`data-integrity-reviewer`,
 * day 21).
 *
 * ## Measured, not reasoned about
 *
 * On login 53196379 the same read sampled US30 at `1791313382` and XAUUSD at `1791313384` against one
 * host reading of `1791302584123` — two seconds apart, because they are two different last quotes.
 * **That is why agreement is checked after rounding to the grid and not as equality**: an equality test
 * would have failed on his terminal, on the first read, for a reason that is not an error.
 */

const SECOND_MS = 1000
const MINUTE_MS = 60 * SECOND_MS
const QUARTER_HOUR_MS = 15 * MINUTE_MS

/** No real UTC offset is further out than +14:00, and a weekend's staleness is far beyond it. */
const MAX_OFFSET_MS = 14 * 60 * MINUTE_MS

/** How far off a whole quarter-hour a reading may land before it stops being a measurement. */
const MAX_RESIDUAL_MS = 60 * SECOND_MS

/**
 * Why the clock could not be measured. Each names what was seen, because "the time is unknown" that he
 * cannot act on is indistinguishable from the app being broken.
 *
 * There is deliberately no reason for *the re-read was of a symbol never sampled*: that is a connector
 * answering about something else, so `ClockSamplesSchema` refuses it and the whole reading becomes
 * `unreadable` (D-241, D-264). A defect is not a verdict about a clock.
 */
export type ClockRefusal = 'no-quote' | 'quote-not-advancing' | 'out-of-range' | 'not-a-quarter-hour' | 'symbols-disagree'

export type BrokerClock =
  | { readonly state: 'measured'; readonly offset_minutes: number }
  | { readonly state: 'unmeasurable'; readonly reason: ClockRefusal; readonly detail: string }

const unmeasurable = (reason: ClockRefusal, detail: string): BrokerClock => ({ state: 'unmeasurable', reason, detail })

/** The offset this one sample implies, in milliseconds: the broker's clock minus his, at that instant. */
function impliedOffsetMs(sample: ClockSample): number {
  return sample.quote_time * SECOND_MS - sample.host_unix_ms
}

const toGrid = (offsetMs: number): number => Math.round(offsetMs / QUARTER_HOUR_MS) * QUARTER_HOUR_MS

const asOffset = (offsetMs: number): string => `${offsetMs >= 0 ? '+' : '-'}${Math.abs(offsetMs) / MINUTE_MS} minutes`

export function brokerClockFrom(clock: ClockSamples): BrokerClock {
  const { samples, recheck } = clock
  const first = samples[0]
  if (first === undefined || recheck === null) {
    return unmeasurable('no-quote', 'no symbol was read, so no quote could be sampled')
  }

  /**
   * The staleness check comes first because a closed market is the likeliest real cause, and because
   * the checks below cannot tell a stale quote from a true offset on their own.
   */
  const before = samples.find((sample) => sample.symbol === recheck.symbol) as ClockSample
  if (recheck.quote_time <= before.quote_time) {
    return unmeasurable(
      'quote-not-advancing',
      `${recheck.symbol}'s last quote stood still at ${String(before.quote_time)} across two reads, so the market is closed and the broker's clock cannot be read from it`,
    )
  }

  const stale = samples.find((sample) => Math.abs(impliedOffsetMs(sample)) > MAX_OFFSET_MS)
  if (stale !== undefined) {
    return unmeasurable(
      'out-of-range',
      `${stale.symbol}'s quote implies ${asOffset(impliedOffsetMs(stale))}, which is no broker's time zone — the quote is old or this machine's clock is wrong`,
    )
  }

  const adrift = samples.find((sample) => Math.abs(impliedOffsetMs(sample) - toGrid(impliedOffsetMs(sample))) > MAX_RESIDUAL_MS)
  if (adrift !== undefined) {
    return unmeasurable(
      'not-a-quarter-hour',
      `${adrift.symbol}'s quote implies ${asOffset(impliedOffsetMs(adrift))}, which is not a whole quarter of an hour`,
    )
  }

  const offsets = samples.map((sample) => toGrid(impliedOffsetMs(sample)))
  const agreed = offsets[0] as number
  const disagreeing = samples.find((_sample, index) => offsets[index] !== agreed)
  if (disagreeing !== undefined) {
    return unmeasurable(
      'symbols-disagree',
      `${first.symbol} implies ${asOffset(agreed)} and ${disagreeing.symbol} implies ${asOffset(toGrid(impliedOffsetMs(disagreeing)))}`,
    )
  }

  return { state: 'measured', offset_minutes: agreed / MINUTE_MS }
}

/**
 * The broker's wall clock, written out so a person can read it — `2026-10-06T11:35:33`, **with no
 * offset**, because none is claimed.
 *
 * This is what is stored verbatim beside the converted instant (§5, owner's ruling, day 21). The
 * absence of a zone is the honest part: the digits are what the broker's History tab shows, and the
 * conversion lives in the column next to it rather than inside this string. Both facts stay recoverable
 * from the row — the stamp is here, and the offset is the difference between this and `occurred_at`.
 *
 * Built from UTC getters rather than `toISOString()`, which the lint rule bans for its slice: the point
 * is that these digits are the broker's clock *labelled as nothing*, and going through a function whose
 * name says UTC is how that gets misread later.
 */
export function brokerStampIso(brokerTimeUnix: number): string {
  const at = new Date(brokerTimeUnix * SECOND_MS)
  const pad = (value: number, width = 2): string => String(value).padStart(width, '0')
  const calendar = `${pad(at.getUTCFullYear(), 4)}-${pad(at.getUTCMonth() + 1)}-${pad(at.getUTCDate())}`
  return `${calendar}T${pad(at.getUTCHours())}:${pad(at.getUTCMinutes())}:${pad(at.getUTCSeconds())}`
}

/** `brokerStampIso`'s inverse: MetaTrader's `YYYY-MM-DDTHH:MM:SS`, read back as broker seconds (UTC arithmetic, no offset). */
export function brokerUnixOfStamp(stamp: string): number {
  const [calendar = '', clock = ''] = stamp.split('T')
  const [year = 0, month = 1, date = 1] = calendar.split('-').map(Number)
  const [hours = 0, minutes = 0, seconds = 0] = clock.split(':').map(Number)
  return Date.UTC(year, month - 1, date, hours, minutes, seconds) / SECOND_MS
}

/**
 * **The instant the deal happened, in HIS offset** (owner's ruling, day 21).
 *
 * The true instant is the broker's stamp less the measured offset. What it is then *rendered* in is a
 * display decision, and the journal already made it: `clockTime` reads the digits straight off the
 * stored string, so a card stamped `+03:00` would print the broker's wall clock — a time that never
 * happened where he was, which is the very thing `client/features/cards/time.ts` exists to prevent.
 * Rendered in his own offset, the card shows 12:05 for a deal the broker stamps 11:35, and that is the
 * minute he lived through.
 *
 * **`nowIsoWithOffset` does the writing, and nothing here repeats it.** It is already "local getters
 * plus the date's own offset", which is exactly what is wanted, and a second date formatter in this
 * codebase would be a second place for a zone to be wrong. It also means the offset comes from the
 * instant itself rather than from today — correct for a back-filled deal in a zone that changes its
 * clocks, which his does not and his broker's does.
 *
 * `day` is **not** derived from this and never will be: the tab is his (§5, and §6's banner).
 */
export function occurredAtFor(brokerTimeUnix: number, offsetMinutes: number): string {
  return nowIsoWithOffset(new Date(brokerTimeUnix * SECOND_MS - offsetMinutes * MINUTE_MS))
}

/**
 * **One measurement, as the clock's history keeps it** (owner's ruling, day 23B-3): the offset, and the broker's own
 * calendar day it was measured on — or null when the clock could not be measured, which is never stored.
 *
 * The day is the **broker's**, read off the re-read quote's own stamp (the latest moment the reading saw): choosing the
 * offset for a deal later goes by the deal's broker date, so the history is keyed on the same clock and the choice is
 * never circular. The digits are `brokerStampIso`'s, so the day cannot disagree with the stamps stored beside cards.
 */
export function measurementOf(clock: ClockSamples): { readonly offset_minutes: number; readonly broker_day: string } | null {
  const measured = brokerClockFrom(clock)
  if (measured.state !== 'measured' || clock.recheck === null) return null
  const [broker_day = ''] = brokerStampIso(clock.recheck.quote_time).split('T')
  return { offset_minutes: measured.offset_minutes, broker_day }
}

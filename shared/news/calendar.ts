/**
 * **MetaTrader's economic calendar, as the recorder EA exports it** (5L-D, owner's ruling in plan mode 2026-10-14,
 * D-549). Pure.
 *
 * Python's `MetaTrader5` package has no calendar function, so the connector cannot read one: the recorder EA reads
 * it with MQL5's `CalendarValueHistory` / `CalendarEventById` / `CalendarCountryById` — calls that only read — and
 * rewrites one file per login in `Common\Files\HamrahJournal\`, at its start and every hour. The journal server
 * reads that file directly, as it reads the chart pictures.
 *
 * ```
 * calendar-<login>.csv
 * #hamrah-calendar v2,<written>,<from>,<to>          recorder 1.40: the range it covers, broker time unix
 * #hamrah-calendar v1,<written, broker time unix>   recorder 1.30: written − 1 hour … written + 7 days
 * v1,<value_id>,<event_id>,<broker time unix>,<currency>,<event code>,<name>,end      one per high-impact event
 * #end,<number of event lines>
 * ```
 *
 * - **Times are the trade server's** — V5 measured FeneFX at UTC+3 (2026-10-11) — encoded as MetaTrader encodes every
 *   broker time: seconds as if that wall clock were UTC, so they compare directly with the guard's `brokerNow`.
 * - **The file is rewritten whole, so it is used only when it is whole**: the `#end` line, with the count of the lines
 *   above it. A file read while the EA is writing it has no `#end` and is not a calendar yet — never an empty one.
 * - Only `CALENDAR_IMPORTANCE_HIGH` events with an exact time are written; the EA filters, and this does not re-judge.
 * - A line of another shape is skipped and counted, never guessed at.
 * - **What the file covers** (WRAP-2, D-565): a day it does not cover whole says nothing about that day's news — not
 *   "no news". 1.40 writes its range; a 1.30 file's is the one that EA read.
 */
export interface CalendarEvent {
  /** The occurrence: one release of one event, MetaTrader's `MqlCalendarValue.id`. */
  readonly value_id: string
  readonly event_id: string
  /** When it is released, on the broker's clock. */
  readonly at_unix: number
  /** The currency it moves, `USD`. */
  readonly currency: string
  /** MetaTrader's ASCII code for the event, `nonfarm-payrolls`. */
  readonly code: string
  /** Its name as the terminal gave it, reduced to ASCII by the EA. */
  readonly name: string
}

export type CalendarReading =
  | {
      readonly state: 'whole'
      readonly written_unix: number
      /** The broker-time range the EA read, inclusive: a release outside it is simply not in the file. */
      readonly from_unix: number
      readonly to_unix: number
      readonly events: readonly CalendarEvent[]
      readonly skipped: number
    }
  /** There, but not whole: being written, or cut short. The last whole one stands until it is. */
  | { readonly state: 'partial' }

export const CALENDAR_HEADER = '#hamrah-calendar v2'
/** Recorder 1.30's header, still read: the range is the one that EA read, an hour back and a week ahead. */
export const CALENDAR_HEADER_V1 = '#hamrah-calendar v1'
const V1_BACK_SECONDS = 3600
const V1_AHEAD_SECONDS = 7 * 86_400

/** The file the EA writes for one login. */
export const calendarFileOf = (login: number): string => `calendar-${String(login)}.csv`

const ID = /^[0-9]{1,20}$/
const WHOLE = /^[0-9]{1,12}$/
const CURRENCY = /^[A-Z]{3}$/
const CODE = /^[A-Za-z0-9._-]{0,64}$/
const NAME = /^[\x20-\x7e]{0,120}$/

export function parseCalendar(text: string): CalendarReading {
  const lines = text.split(/\r?\n/).filter((line) => line !== '')
  const [header, ...rest] = lines
  const last = rest.at(-1)
  const end = last === undefined ? null : /^#end,([0-9]{1,6})$/.exec(last)
  const range = header === undefined ? null : rangeOf(header)
  if (range === null || end === null) return { state: 'partial' }
  const body = rest.slice(0, -1)
  if (Number(end[1]) !== body.length) return { state: 'partial' }

  const events: CalendarEvent[] = []
  for (const line of body) {
    const event = parseEventLine(line)
    if (event !== null) events.push(event)
  }
  return { state: 'whole', ...range, events, skipped: body.length - events.length }
}

function rangeOf(header: string): { written_unix: number; from_unix: number; to_unix: number } | null {
  const v2 = new RegExp(`^${CALENDAR_HEADER},([0-9]{1,12}),([0-9]{1,12}),([0-9]{1,12})$`).exec(header)
  if (v2 !== null) return { written_unix: Number(v2[1]), from_unix: Number(v2[2]), to_unix: Number(v2[3]) }
  const v1 = new RegExp(`^${CALENDAR_HEADER_V1},([0-9]{1,12})$`).exec(header)
  if (v1 === null) return null
  const written = Number(v1[1])
  return { written_unix: written, from_unix: written - V1_BACK_SECONDS, to_unix: written + V1_AHEAD_SECONDS }
}

function parseEventLine(line: string): CalendarEvent | null {
  const parts = line.split(',')
  if (parts.length !== 8) return null
  const [version, value_id = '', event_id = '', at = '', currency = '', code = '', name = '', end] = parts
  if (version !== 'v1' || end !== 'end') return null
  if (!ID.test(value_id) || !ID.test(event_id) || !WHOLE.test(at) || !CURRENCY.test(currency) || !CODE.test(code) || !NAME.test(name)) return null
  return { value_id, event_id, at_unix: Number(at), currency, code, name }
}

/**
 * The currencies whose calendar can move a symbol: the ISO codes among its first six letters. Metals and indices are
 * not calendar currencies, so XAUUSD is USD alone; a broker's suffix is ignored, so `EURUSD.m` is EUR and USD.
 */
const CALENDAR_CURRENCIES: ReadonlySet<string> = new Set(['USD', 'EUR', 'GBP', 'JPY', 'CHF', 'CAD', 'AUD', 'NZD', 'CNY'])

export function currenciesOf(symbol: string): string[] {
  const letters = /^[A-Za-z]{6}/.exec(symbol)?.[0].toUpperCase()
  if (letters === undefined) return []
  return [letters.slice(0, 3), letters.slice(3, 6)].filter((code, index, all) => CALENDAR_CURRENCIES.has(code) && all.indexOf(code) === index)
}

/** w_news's window: a high-impact release within this many minutes either side of now (CTX-1, D-560). A constant by the scope ruling, not a setting. */
export const NEWS_WEIGHT_WINDOW_MINUTES = 30

/**
 * SIG-A's news block: a signal within this many minutes either side of a high-impact release of its currencies is
 * `news_blocked` (D-856). Here, not in `server/signals/`, since STATS-1B's breakout buckets read the same 15 minutes
 * ("news < 15 min / ≥ 15 min", BRK-3) — one number, never a copy (D-907).
 */
export const NEWS_BLOCK_MINUTES = 15

/**
 * **The currencies with a high-impact release within ±`windowMinutes` of now** — what w_news is read from (D-560).
 * Every release in the file counts, one he marked «نادیده» too: that is about being warned, and the weight is about
 * the size. The EA writes high-impact releases only, so nothing is filtered by impact here. Pure.
 */
export function activeCurrencies(events: readonly Pick<CalendarEvent, 'at_unix' | 'currency'>[], brokerNow: number, windowMinutes: number): string[] {
  const window = windowMinutes * 60
  const active = events.filter((event) => Math.abs(event.at_unix - brokerNow) <= window).map((event) => event.currency)
  return [...new Set(active)].sort()
}

/**
 * **Signed whole minutes from the nearest release of `currencies` to `at`** (BRK-1, D-868): − while it is still ahead,
 * + once it has passed, truncated toward zero; of two as near, the one ahead. Null when no currency is named, or when the
 * file does not cover `at` ± that distance — a release just beyond its range could be nearer (D-565's rule: a span the
 * file does not cover says nothing). Every release counts, one he marked «نادیده» too: a fact about the market.
 */
export function minutesFromNearestRelease(calendar: Pick<CalendarReading & { state: 'whole' }, 'from_unix' | 'to_unix' | 'events'>, currencies: readonly string[], at: number): number | null {
  const nearest = calendar.events
    .filter((event) => currencies.includes(event.currency))
    .reduce<number | null>((best, event) => {
      const distance = at - event.at_unix
      return best === null || Math.abs(distance) < Math.abs(best) || (Math.abs(distance) === Math.abs(best) && distance < best) ? distance : best
    }, null)
  if (nearest === null || at - Math.abs(nearest) < calendar.from_unix || at + Math.abs(nearest) > calendar.to_unix) return null
  return nearest < 0 ? 0 - Math.floor(-nearest / 60) : Math.floor(nearest / 60) // `0 −`: never a −0
}

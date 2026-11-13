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
 * #hamrah-calendar v3,<written>,<from>,<to>          recorder 1.50: as v2; each line names its importance
 * v2,<value_id>,<event_id>,<broker time unix>,<currency>,<event code>,<name>,<HIGH|MEDIUM>,end   one per release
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
 * - **Releases with an exact time, high and medium since 1.50** (GREEN-4, D-984) — MetaTrader's `MODERATE` is `MEDIUM`
 *   here. A v1 or v2 file holds the high-impact ones only, so its lines read as `HIGH` (his brief: "a file without the
 *   column reads as all HIGH"). The new field came with a new header, not under v2: an older journal reading v2 lines
 *   of nine fields would have skipped every one and said "no news" — under v3 it says the calendar is not whole.
 * - **Only a high-impact release acts** (`isHigh`): every reader that blocks, grades, sizes, warns or marks a news day
 *   filters by it; a medium release is shown on the day's news line and nothing more (D-985).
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
  /** MetaTrader's importance: `HIGH`, or `MEDIUM` for its `MODERATE` — a v1/v2 line is `HIGH` (GREEN-4, D-984). */
  readonly importance: Importance
}

export const IMPORTANCES = ['HIGH', 'MEDIUM'] as const
export type Importance = (typeof IMPORTANCES)[number]

/**
 * **The one test of whether a release may act** (GREEN-4, D-985): R22, R23, w_news and the grades, SIG-A's block,
 * BRK's distance, the prep card's windows, a news day — each filters by it. A medium release never blocks, grades,
 * sizes, warns or silences; it is shown on the news line, hollow.
 */
export const isHigh = (event: Pick<CalendarEvent, 'importance'>): boolean => event.importance === 'HIGH'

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

export const CALENDAR_HEADER = '#hamrah-calendar v3'
/** Recorder 1.40's header, still read: v2's range, lines of eight fields, every release high-impact. */
export const CALENDAR_HEADER_V2 = '#hamrah-calendar v2'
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

  const { lines: shape, ...covered } = range
  const events: CalendarEvent[] = []
  for (const line of body) {
    const event = parseEventLine(line, shape)
    if (event !== null) events.push(event)
  }
  return { state: 'whole', ...covered, events, skipped: body.length - events.length }
}

/** The header's range, and the shape its lines take: `v2` lines (with the importance) under v3 only. */
function rangeOf(header: string): { written_unix: number; from_unix: number; to_unix: number; lines: 'v1' | 'v2' } | null {
  for (const [prefix, lines] of [[CALENDAR_HEADER, 'v2'], [CALENDAR_HEADER_V2, 'v1']] as const) {
    const ranged = new RegExp(`^${prefix},([0-9]{1,12}),([0-9]{1,12}),([0-9]{1,12})$`).exec(header)
    if (ranged !== null) return { written_unix: Number(ranged[1]), from_unix: Number(ranged[2]), to_unix: Number(ranged[3]), lines }
  }
  const v1 = new RegExp(`^${CALENDAR_HEADER_V1},([0-9]{1,12})$`).exec(header)
  if (v1 === null) return null
  const written = Number(v1[1])
  return { written_unix: written, from_unix: written - V1_BACK_SECONDS, to_unix: written + V1_AHEAD_SECONDS, lines: 'v1' }
}

/** One release line: `v1` — eight fields, high-impact by the file's own rule — or `v2`, nine, its importance named. */
function parseEventLine(line: string, shape: 'v1' | 'v2'): CalendarEvent | null {
  const parts = line.split(',')
  if (parts.length !== (shape === 'v2' ? 9 : 8)) return null
  const [version, value_id = '', event_id = '', at = '', currency = '', code = '', name = ''] = parts
  const importance = shape === 'v2' ? IMPORTANCES.find((one) => one === parts[7]) : 'HIGH'
  if (version !== shape || parts.at(-1) !== 'end' || importance === undefined) return null
  if (!ID.test(value_id) || !ID.test(event_id) || !WHOLE.test(at) || !CURRENCY.test(currency) || !CODE.test(code) || !NAME.test(name)) return null
  return { value_id, event_id, at_unix: Number(at), currency, code, name, importance }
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
 * **The currencies with a high-impact release within ±`windowMinutes` of now** — what w_news is read from (D-560), so
 * PLAN-3's «نزدیک خبر» grade, the prep grade's ±30 minutes and the sizing; and SIG-A's ±15-minute block (D-856). Every
 * high-impact release counts, one he marked «نادیده» too: that is about being warned, and the weight is about the
 * size. **A medium release counts for nothing** (`isHigh`, GREEN-4, D-985). Pure.
 */
export function activeCurrencies(events: readonly Pick<CalendarEvent, 'at_unix' | 'currency' | 'importance'>[], brokerNow: number, windowMinutes: number): string[] {
  const window = windowMinutes * 60
  const active = events.filter((event) => isHigh(event) && Math.abs(event.at_unix - brokerNow) <= window).map((event) => event.currency)
  return [...new Set(active)].sort()
}

/**
 * **Signed whole minutes from the nearest release of `currencies` to `at`** (BRK-1, D-868): − while it is still ahead,
 * + once it has passed, truncated toward zero; of two as near, the one ahead. Null when no currency is named, or when the
 * file does not cover `at` ± that distance — a release just beyond its range could be nearer (D-565's rule: a span the
 * file does not cover says nothing). Every high-impact release counts, one he marked «نادیده» too: a fact about the
 * market. A medium one is not "news" to the breakout buckets (`isHigh`, GREEN-4, D-985).
 */
export function minutesFromNearestRelease(calendar: Pick<CalendarReading & { state: 'whole' }, 'from_unix' | 'to_unix' | 'events'>, currencies: readonly string[], at: number): number | null {
  const nearest = calendar.events
    .filter((event) => isHigh(event) && currencies.includes(event.currency))
    .reduce<number | null>((best, event) => {
      const distance = at - event.at_unix
      return best === null || Math.abs(distance) < Math.abs(best) || (Math.abs(distance) === Math.abs(best) && distance < best) ? distance : best
    }, null)
  if (nearest === null || at - Math.abs(nearest) < calendar.from_unix || at + Math.abs(nearest) > calendar.to_unix) return null
  return nearest < 0 ? 0 - Math.floor(-nearest / 60) : Math.floor(nearest / 60) // `0 −`: never a −0
}

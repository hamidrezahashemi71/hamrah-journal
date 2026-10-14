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
 * #hamrah-calendar v1,<written, broker time unix>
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
  | { readonly state: 'whole'; readonly written_unix: number; readonly events: readonly CalendarEvent[]; readonly skipped: number }
  /** There, but not whole: being written, or cut short. The last whole one stands until it is. */
  | { readonly state: 'partial' }

export const CALENDAR_HEADER = '#hamrah-calendar v1'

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
  const written = header === undefined ? null : new RegExp(`^${CALENDAR_HEADER},([0-9]{1,12})$`).exec(header)
  if (written === null || end === null) return { state: 'partial' }
  const body = rest.slice(0, -1)
  if (Number(end[1]) !== body.length) return { state: 'partial' }

  const events: CalendarEvent[] = []
  for (const line of body) {
    const event = parseEventLine(line)
    if (event !== null) events.push(event)
  }
  return { state: 'whole', written_unix: Number(written[1]), events, skipped: body.length - events.length }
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
 * **The currencies with a high-impact release within ±`windowMinutes` of now** — what w_news is read from (D-560).
 * Every release in the file counts, one he marked «نادیده» too: that is about being warned, and the weight is about
 * the size. The EA writes high-impact releases only, so nothing is filtered by impact here. Pure.
 */
export function activeCurrencies(events: readonly Pick<CalendarEvent, 'at_unix' | 'currency'>[], brokerNow: number, windowMinutes: number): string[] {
  const window = windowMinutes * 60
  const active = events.filter((event) => Math.abs(event.at_unix - brokerNow) <= window).map((event) => event.currency)
  return [...new Set(active)].sort()
}

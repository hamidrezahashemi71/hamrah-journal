import { decimalProblem, parseDecimalToScaled } from '../price.ts'
import type { PrepLabel, PrepLevelKind } from '../schemas/prep.ts'

/**
 * **The file the «Hamrah Prep» indicator writes, read** (PREP-1, spec §6 as amended by D-937). Pure.
 *
 * ```
 * Common\Files\HamrahJournal\prep\<login>_<SYMBOL>_<YYYYMMDD>.csv          ANSI, comma, a header
 * broker_day,symbol,kind,price,touches_48h,label,computed_at
 * 2026-11-09,XAUUSD,CTX,,,RANGE;ratio=0.4257;move_atr=8.01;atr5=4.27;atr1=1.62;m5_bars=102;close=4100.13,2026-11-09T09:30:00
 * 2026-11-09,XAUUSD,PDH,4107.05,2,,2026-11-09T09:30:00                    PDH · PDL · OR-H · OR-L: touches, no label
 * 2026-11-09,XAUUSD,MM,4134.60,,,2026-11-09T09:30:00                      trend days only
 * 2026-11-09,XAUUSD,RN,4100.00,,above,2026-11-09T09:30:00                 one above and one below the 09:30 close
 * #end,<number of lines between the header and this one>
 * ```
 *
 * - **The login is in the name**: MetaTrader's Common folder is every terminal's, so Alpari's and FeneFX's XAUUSD files
 *   for one day would otherwise be one file, written by whichever ran last (D-937).
 * - **Whole or nothing** — the calendar's rule (`shared/news/calendar.ts`): a file without its `#end` line, or with a
 *   count that is not its own, is being written and is not read yet (`PARTIAL`, waited for, never reported).
 * - Every figure stays the file's own digits until the instrument's scale is known (`scalePrep`), and is never a float.
 * - Anything of another shape refuses the whole file, with what was wrong: a frozen fact is never half-read.
 */

export const PREP_HEADER = 'broker_day,symbol,kind,price,touches_48h,label,computed_at'

/** A login of at most 15 digits — every MetaTrader login, and always an exact number (`Number`'s 2^53). */
const NAME = /^([1-9][0-9]{0,14})_(.+)_([0-9]{4})([0-9]{2})([0-9]{2})\.csv$/
const DAY = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/
const AT = /^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}$/
const PRICE = /^[0-9]{1,12}(\.[0-9]{1,8})?$/
const COUNT = /^[0-9]{1,6}$/
const RATIO = /^-?[01]\.[0-9]{4}$/
const HUNDREDTHS = /^[0-9]{1,6}\.[0-9]{2}$/

/** What a file's name says: whose terminal, which chart, which day. */
export interface PrepFileName {
  readonly login: number
  readonly symbol: string
  readonly broker_day: string
}

export function prepFileNameOf(name: string): PrepFileName | null {
  const match = NAME.exec(name)
  if (match === null) return null
  const [, login = '', symbol = '', year = '', month = '', day = ''] = match
  return { login: Number(login), symbol, broker_day: `${year}-${month}-${day}` }
}

/** The file's name for a login, a symbol and a broker day — the indicator's rule, said once for the tests and README. */
export const prepFileName = (login: number, symbol: string, brokerDay: string): string => `${String(login)}_${symbol}_${brokerDay.replaceAll('-', '')}.csv`

export interface PrepFileLevel {
  readonly kind: PrepLevelKind
  /** The file's digits, as written. */
  readonly price: string
  readonly touches_48h: number | null
}

export interface PrepFile extends PrepFileName {
  readonly label: PrepLabel
  readonly ratio_bp: number
  readonly move_atr_hundredths: number
  readonly atr5: string
  readonly atr1: string
  readonly m5_bars: number
  /** The 09:30 close the window froze on (UX-8 A4, D-979) — a later indicator's `close=`; null in a file from before it. */
  readonly close: string | null
  readonly computed_at_broker: string
  readonly levels: readonly PrepFileLevel[]
}

export type PrepRefusal = 'NAME' | 'PARTIAL' | 'HEADER' | 'LINE' | 'MISMATCH' | 'CONTEXT' | 'KINDS'

export type PrepRead = { readonly ok: true; readonly file: PrepFile } | { readonly ok: false; readonly reason: PrepRefusal; readonly detail: string }

const refuse = (reason: PrepRefusal, detail: string): PrepRead => ({ ok: false, reason, detail })

const LABELS: Readonly<Record<string, PrepLabel>> = { TREND_UP: 'UP', TREND_DOWN: 'DOWN', RANGE: 'RANGE' }
const CONTEXT_KEYS = ['ratio', 'move_atr', 'atr5', 'atr1', 'm5_bars'] as const
/** Said by a later indicator only (UX-8 A4): a file without it is read as before, its close unknown. */
const LATER_KEYS = ['close'] as const

/** `0.4257` → 4257, `-0.8200` → −8200: the sign kept apart, the digits read as digits. */
function ratioBpOf(text: string): number | null {
  if (!RATIO.test(text)) return null
  const bp = parseDecimalToScaled(text.replace('-', ''), 10_000, 'ratio')
  return bp > 10_000 ? null : text.startsWith('-') ? 0 - bp : bp
}

type Context = Pick<PrepFile, 'label' | 'ratio_bp' | 'move_atr_hundredths' | 'atr5' | 'atr1' | 'm5_bars' | 'close'>

function contextOf(text: string): Context | null {
  const [labelText = '', ...pairs] = text.split(';')
  const label = LABELS[labelText]
  const values = new Map(pairs.map((pair) => [pair.slice(0, pair.indexOf('=')), pair.slice(pair.indexOf('=') + 1)]))
  const later = LATER_KEYS.filter((key) => values.has(key)).length
  if (label === undefined || pairs.some((pair) => !pair.includes('=')) || pairs.length !== values.size || values.size !== CONTEXT_KEYS.length + later || CONTEXT_KEYS.some((key) => !values.has(key))) return null
  const ratio = ratioBpOf(values.get('ratio') ?? '')
  const move = values.get('move_atr') ?? ''
  const [atr5 = '', atr1 = '', bars = ''] = [values.get('atr5'), values.get('atr1'), values.get('m5_bars')]
  const close = values.get('close') ?? null
  if (ratio === null || !HUNDREDTHS.test(move) || !PRICE.test(atr5) || !PRICE.test(atr1) || !COUNT.test(bars) || (close !== null && !PRICE.test(close))) return null
  if (Number(bars) < 60) return null
  return { label, ratio_bp: ratio, move_atr_hundredths: parseDecimalToScaled(move, 100, 'multiple'), atr5, atr1, m5_bars: Number(bars), close }
}

const TRADABLE = new Set(['PDH', 'PDL', 'OR-H', 'OR-L'])

/**
 * One level line's kind, price and touches — null when it is not a level line of the shape its kind takes. `tag` is the
 * file's own word (`RN` with `above`/`below` is one kind each here); read through a table, never branched on.
 */
const LEVEL_TAGS: Readonly<Record<string, (label: string) => PrepLevelKind | null>> = {
  PDH: (label) => (label === '' ? 'PDH' : null),
  PDL: (label) => (label === '' ? 'PDL' : null),
  'OR-H': (label) => (label === '' ? 'OR-H' : null),
  'OR-L': (label) => (label === '' ? 'OR-L' : null),
  MM: (label) => (label === '' ? 'MM' : null),
  RN: (label) => (label === 'above' ? 'RN-ABOVE' : label === 'below' ? 'RN-BELOW' : null),
}

function levelOf(tag: string, price: string, touches: string, label: string): PrepFileLevel | null {
  const level = Object.hasOwn(LEVEL_TAGS, tag) ? (LEVEL_TAGS[tag]?.(label) ?? null) : null
  if (level === null || !PRICE.test(price)) return null
  if (TRADABLE.has(tag)) return COUNT.test(touches) ? { kind: level, price, touches_48h: Number(touches) } : null
  return touches === '' ? { kind: level, price, touches_48h: null } : null
}

export function parsePrepFile(name: string, text: string): PrepRead {
  const named = prepFileNameOf(name)
  if (named === null) return refuse('NAME', name)
  const lines = text.split(/\r?\n/)
  while (lines.at(-1) === '') lines.pop()
  const end = /^#end,([0-9]{1,6})$/.exec(lines.at(-1) ?? '')
  const body = lines.slice(1, -1)
  if (end === null || Number(end[1]) !== body.length) return refuse('PARTIAL', name)
  if (lines[0] !== PREP_HEADER) return refuse('HEADER', lines[0] ?? '')

  let context: Context | null = null
  let computedAt: string | null = null
  const levels: PrepFileLevel[] = []
  for (const [index, line] of body.entries()) {
    const cells = line.split(',')
    const [day = '', symbol = '', tag = '', price = '', touches = '', label = '', at = ''] = cells
    if (cells.length !== 7 || !DAY.test(day) || !AT.test(at)) return refuse('LINE', `${String(index + 2)}: ${line}`)
    if (day !== named.broker_day || symbol !== named.symbol || at.slice(0, 10) !== day || (computedAt !== null && at !== computedAt)) return refuse('MISMATCH', `${String(index + 2)}: ${line}`)
    computedAt = at
    if (tag === 'CTX') {
      const found: Context | null = price === '' && touches === '' && context === null ? contextOf(label) : null
      if (found === null) return refuse('CONTEXT', `${String(index + 2)}: ${line}`)
      context = found
      continue
    }
    const level = levelOf(tag, price, touches, label)
    if (level === null) return refuse('LINE', `${String(index + 2)}: ${line}`)
    if (new Set(levels.map((one) => one.kind)).has(level.kind)) return refuse('KINDS', `${level.kind} twice`)
    levels.push(level)
  }
  if (context === null || computedAt === null) return refuse('KINDS', 'no CTX line')
  const kinds = new Set(levels.map((level) => level.kind))
  const missing = ['PDH', 'PDL', 'OR-H', 'OR-L', 'RN-ABOVE', 'RN-BELOW'].filter((kind) => !kinds.has(kind as PrepLevelKind))
  if (missing.length > 0) return refuse('KINDS', `missing ${missing.join(' ')}`)
  // MM is drawn on a trend day and on no other (spec §3): its presence must agree with the file's own label.
  if (kinds.has('MM') !== (context.label !== 'RANGE')) return refuse('KINDS', `MM on a ${context.label} day`)
  return { ok: true, file: { ...named, ...context, computed_at_broker: computedAt, levels } }
}

/** The file's figures at the instrument's scale — or the first figure quoted finer than the instrument is. */
export type PrepScaled =
  | { readonly ok: true; readonly atr5_scaled: number; readonly atr1_scaled: number; readonly close_scaled: number | null; readonly levels: readonly { readonly kind: PrepLevelKind; readonly price_scaled: number; readonly touches_48h: number | null }[] }
  | { readonly ok: false; readonly figure: string }

export function scalePrep(file: PrepFile, priceScale: number): PrepScaled {
  const figures = [file.atr5, file.atr1, ...(file.close === null ? [] : [file.close]), ...file.levels.map((level) => level.price)]
  const finer = figures.find((figure) => decimalProblem(figure, priceScale) !== null)
  if (finer !== undefined) return { ok: false, figure: finer }
  const scaled = (figure: string): number => parseDecimalToScaled(figure, priceScale, 'price')
  const levels = file.levels.map((level) => ({ kind: level.kind, price_scaled: scaled(level.price), touches_48h: level.touches_48h }))
  const close = file.close === null ? null : scaled(file.close)
  if ([scaled(file.atr5), scaled(file.atr1), ...(close === null ? [] : [close]), ...levels.map((level) => level.price_scaled)].some((value) => value <= 0)) return { ok: false, figure: '0' }
  return { ok: true, atr5_scaled: scaled(file.atr5), atr1_scaled: scaled(file.atr1), close_scaled: close, levels }
}

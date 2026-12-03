import { INDICATOR_KEY, INDICATOR_VALUE } from '../schemas/chart-indicator.ts'

/**
 * **What «Hamrah Prep» 1.03 says about itself, chart by chart** (CHART-1, the plan's §2.2–2.3, completed here; D-1129) — pure.
 * The indicator writes `prep\status_<login>_<SYMBOL>_<TF>.txt` every 5 s and after a redraw a journal file caused, and once
 * more, «stopped», when it is removed; the journal reads it, never writes it. ASCII, CRLF, written whole:
 *
 * ```
 * #hamrah-prep-status v1,<login>,<SYMBOL>,<TF>,<version>,<running|stopped>
 * item,<key>,<type>,<value>,<source>,<min>,<max>,<step>,<choices>,<label>
 * drawn,<plans|levels|settings>,<day or ->,<rows drawn>,<rows refused>
 * #end,<rows>
 * ```
 *
 * - **Its switches are its own** (C14): each `item` is a display input it lets the journal set — `flag` `0`/`1`,
 *   `hundredths` an integer within `min`–`max` by `step`, `color` `#rrggbb`, `choice` one of `choices` (`a|b`); `source`
 *   says whether the value is the journal's (`file`) or the input's. **`label` is last** and may hold commas. A later
 *   indicator's new switch of a known type needs no journal change; a type or a row this reader does not know is passed by.
 * - **`drawn`**: what it last read of each journal file — its day (`-` for the settings file, which names none), the rows
 *   it drew and the rows it refused.
 * - **Whole or nothing**: no `#end`, a count that does not match, or a row that does not read — null; the next read (5 s)
 *   takes the next file.
 */

export const STATUS_HEAD = '#hamrah-prep-status v1'

export const ITEM_TYPES = ['flag', 'hundredths', 'color', 'choice'] as const
export type ItemType = (typeof ITEM_TYPES)[number]
export const DRAWN_FILES = ['plans', 'levels', 'settings'] as const
export type DrawnFile = (typeof DRAWN_FILES)[number]

export interface IndicatorItem {
  readonly key: string
  readonly type: ItemType
  readonly value: string
  readonly source: 'file' | 'input'
  readonly min: number | null
  readonly max: number | null
  readonly step: number | null
  readonly choices: readonly string[]
  readonly label: string
}

export interface DrawnReport {
  readonly file: DrawnFile
  readonly day: string | null
  readonly rows: number
  readonly refused: number
}

export interface IndicatorStatus {
  readonly login: number
  readonly symbol: string
  readonly timeframe: string
  readonly version: string
  readonly state: 'running' | 'stopped'
  readonly items: readonly IndicatorItem[]
  readonly drawn: readonly DrawnReport[]
}

/** `status_<login>_<SYMBOL>_<TF>.txt` — one per chart. */
export function statusFileName(login: number, symbol: string, timeframe: string): string {
  return `status_${String(login)}_${symbol}_${timeframe}.txt`
}

const STATUS_NAME = /^status_[1-9]\d{0,19}_[A-Za-z0-9.#_-]{1,24}_[A-Z][A-Z0-9]{0,3}\.txt$/

/** A status file of this login, by its name alone — `.txt`, so neither the journal's names nor the prep watcher's. */
export function isStatusFileOf(login: number, name: string): boolean {
  return name.startsWith(`status_${String(login)}_`) && STATUS_NAME.test(name)
}

const COUNT = /^(0|[1-9]\d{0,5})$/
const BOUND = /^(-?\d{1,6})?$/
const ASCII = /^[\x20-\x7e]*$/

/** A row's fields: the first `fixed`, then the rest joined back — the label, last, keeps its commas. */
function fieldsOf(row: string, fixed: number): string[] | null {
  const parts = row.split(',')
  if (parts.length < fixed + 1) return null
  return [...parts.slice(0, fixed), parts.slice(fixed).join(',')]
}

const bound = (text: string): number | null => (text === '' ? null : Number(text))

/** One `item` row, or null when it does not read; `'pass'` for a type this reader does not know. */
function itemOf(row: string): IndicatorItem | 'pass' | null {
  const f = fieldsOf(row, 9)
  if (f === null) return null
  const [, key = '', type = '', value = '', source = '', min = '', max = '', step = '', choices = '', label = ''] = f
  if (!INDICATOR_KEY.test(key) || !INDICATOR_VALUE.test(value) || (source !== 'file' && source !== 'input')) return null
  if (!BOUND.test(min) || !BOUND.test(max) || !BOUND.test(step) || label.trim() === '') return null
  if (choices !== '' && !choices.split('|').every((choice) => INDICATOR_VALUE.test(choice))) return null
  const known = ITEM_TYPES.find((name) => name === type)
  if (known === undefined) return 'pass'
  return { key, type: known, value, source, min: bound(min), max: bound(max), step: bound(step), choices: choices === '' ? [] : choices.split('|'), label }
}

function drawnOf(row: string): DrawnReport | 'pass' | null {
  const parts = row.split(',')
  if (parts.length !== 5) return null
  const [, file = '', day = '', rows = '', refused = ''] = parts
  if ((day !== '-' && !/^\d{4}-\d{2}-\d{2}$/.test(day)) || !COUNT.test(rows) || !COUNT.test(refused)) return null
  const known = DRAWN_FILES.find((name) => name === file)
  return known === undefined ? 'pass' : { file: known, day: day === '-' ? null : day, rows: Number(rows), refused: Number(refused) }
}

/** The file read whole, or null. */
export function parseStatus(text: string): IndicatorStatus | null {
  if (!ASCII.test(text.replace(/\r?\n/g, ''))) return null
  const lines = text.split(/\r?\n/)
  if (lines.at(-1) === '') lines.pop()
  const head = (lines[0] ?? '').split(',')
  const last = (lines.at(-1) ?? '').split(',')
  if (lines.length < 2 || last.length !== 2 || last[0] !== '#end' || last[1] !== String(lines.length - 2)) return null
  const [mark, login = '', symbol = '', timeframe = '', version = '', state = ''] = head
  if (head.length !== 6 || mark !== STATUS_HEAD || !/^[1-9]\d{0,19}$/.test(login) || !/^[A-Za-z0-9.#_-]{1,24}$/.test(symbol)) return null
  if (!/^[A-Z][A-Z0-9]{0,3}$/.test(timeframe) || !/^\d{1,3}\.\d{1,3}$/.test(version) || (state !== 'running' && state !== 'stopped')) return null
  const items: IndicatorItem[] = []
  const drawn: DrawnReport[] = []
  for (const row of lines.slice(1, -1)) {
    const tag = row.split(',', 1)[0]
    const read = tag === 'item' ? itemOf(row) : tag === 'drawn' ? drawnOf(row) : 'pass'
    if (read === null) return null
    if (read === 'pass') continue
    if ('key' in read) items.push(read)
    else drawn.push(read)
  }
  return { login: Number(login), symbol, timeframe, version, state, items, drawn }
}

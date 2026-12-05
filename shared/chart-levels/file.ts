import { formatScaled } from '../price.ts'
import { ChartLevelLabelSchema, type ChartLevelKind, type ChartLevelRow } from '../schemas/chart-level.ts'

/**
 * **The journal's levels file — his levels, for «Hamrah Prep» to draw** (CHART-1, D-1128; the plan's §2.3). Pure: the
 * rows come from `chart_levels` (today's live rows and his kept ones), the bytes are what indicator 1.03 reads — the same
 * bytes `indicator/tests/fixtures/` holds for its self-test (session 2), pinned here.
 *
 * ```
 * #hamrah-levels v1,<login>,<SYMBOL>,<broker day>
 * level_id,kind,price,upper,label
 * <level id>,Z,3625.00,3628.90,ناحیهٔ فروش
 * #end,<rows>
 * ```
 *
 * - **UTF-8, no BOM, CRLF, written whole** — `#end,<rows>` last (the whole-file rule, D-549); no rows is still a file.
 * - **The day is in the header**: the indicator draws only a file of its broker day, so at broker midnight yesterday's
 *   levels leave the chart by themselves — a kept level is written again under the new day.
 * - **`kind`**: `-` none, `R` resistance, `S` support, `Z` zone, `N` note — only its colour and style.
 * - **`upper`** is empty for a line. **`label` is last** and may hold commas: the reader joins the rest of the row. Never
 *   empty: a level with no meaning carries its price text (`priceText`, CHART-FIX-1).
 * - **A row the file cannot carry is skipped and said, never thrown** (data-integrity-reviewer's MAJOR 5 on the plan):
 *   a label with a control character, or a level whose scale is no longer its instrument's (it would be drawn ten times
 *   off). One bad row never takes the other levels off the chart.
 */

export const LEVELS_PREFIX = 'levels_'
export const LEVELS_HEAD = '#hamrah-levels v1'
export const LEVELS_COLUMNS = 'level_id,kind,price,upper,label'
const EOL = '\r\n'

/** The kind's letter in the file — a lookup, never a branch on the kind (rule 7's spirit for any kind). */
const LETTER: Readonly<Record<ChartLevelKind | 'NONE', string>> = { NONE: '-', RESISTANCE: 'R', SUPPORT: 'S', ZONE: 'Z', NOTE: 'N' }

/** The level's columns a file is written from. */
export type LevelsRow = Pick<ChartLevelRow, 'id' | 'kind' | 'price_scaled' | 'upper_scaled' | 'price_scale' | 'label'>

export interface LevelsFile {
  readonly login: number
  readonly symbol: string
  readonly brokerDay: string
  /** The instrument's scale now — a row written at another is skipped. */
  readonly priceScale: number
  readonly rows: readonly LevelsRow[]
}

/** Why a row was left out of its file — said once in the log, never on the page. */
export interface SkippedLevel {
  readonly id: string
  readonly why: 'scale' | 'label' | 'id'
}

/** `levels_<login>_<SYMBOL>.csv` — the login first, as the plans file's. */
export function levelsFileName(login: number, symbol: string): string {
  return `${LEVELS_PREFIX}${String(login)}_${symbol}.csv`
}

/**
 * **A level with no meaning is written with its price as its label** (CHART-FIX-1, D-1149): indicator 1.03 refuses a row
 * whose label is empty (`LevelRowOf`), so a level he typed as a price alone was counted and never drawn. The text is the
 * indicator's own `line.price` — the price, or a zone's `lo-hi` — exactly what its `level_text` = price draws. The table
 * keeps the empty meaning and the panel shows the row as he typed it; only the file says the price.
 */
const priceText = (price: string, upper: string): string => (upper === '' ? price : `${price}-${upper}`)

const SAFE_ID = /^[0-9A-Za-z-]{1,40}$/
const SAFE_SYMBOL = /^[\x21-\x2b\x2d-\x7e]+$/

/**
 * The whole file as text, and the rows it left out. Throws only on a header it could not write (a defect of the caller:
 * a symbol, a day or a login no file of the journal could carry).
 */
export function levelsText(file: LevelsFile): { readonly text: string; readonly skipped: readonly SkippedLevel[] } {
  if (!SAFE_SYMBOL.test(file.symbol) || !/^\d{4}-\d{2}-\d{2}$/.test(file.brokerDay) || !Number.isInteger(file.login) || file.login <= 0) {
    throw new Error(`a levels file for ${String(file.login)} ${file.symbol} ${file.brokerDay} cannot be written`)
  }
  const skipped: SkippedLevel[] = []
  const lines: string[] = []
  for (const row of file.rows) {
    if (!SAFE_ID.test(row.id)) skipped.push({ id: row.id, why: 'id' })
    else if (row.price_scale !== file.priceScale) skipped.push({ id: row.id, why: 'scale' })
    else if (!ChartLevelLabelSchema.safeParse(row.label).success) skipped.push({ id: row.id, why: 'label' })
    else {
      const price = formatScaled(row.price_scaled, row.price_scale)
      const upper = row.upper_scaled === null ? '' : formatScaled(row.upper_scaled, row.price_scale)
      lines.push([row.id, LETTER[row.kind ?? 'NONE'], price, upper, row.label === '' ? priceText(price, upper) : row.label].join(','))
    }
  }
  const text = [`${LEVELS_HEAD},${String(file.login)},${file.symbol},${file.brokerDay}`, LEVELS_COLUMNS, ...lines, `#end,${String(lines.length)}`]
    .map((line) => `${line}${EOL}`)
    .join('')
  return { text, skipped }
}

/**
 * **A levels file no account and symbol asks for any more, emptied** — its header and day kept, no rows, so the chart lets
 * go of its levels now. Null when the text is not a levels file: then it is left alone.
 */
export function emptiedLevelsText(text: string): string | null {
  const head = text.split(EOL)[0] ?? ''
  if (!head.startsWith(`${LEVELS_HEAD},`) || !/^[ -~]+$/.test(head)) return null
  return [head, LEVELS_COLUMNS, '#end,0'].map((line) => `${line}${EOL}`).join('')
}

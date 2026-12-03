import { decimalProblem, formatScaled, parsePriceToScaled } from '../price.ts'
import type { Card } from '../schemas/card.ts'
import { ALL_LINES, type ChartLine, type ChartLines } from '../schemas/plan-chart-lines.ts'
import { approxFiguresOf } from './approx.ts'

/**
 * **The journal's plans file — what «Hamrah Prep» draws on the chart** (PLAN-LINES-1, D-960). Pure: the rows come from
 * the open #plans he marked «نمایش روی چارت», and the bytes are what `indicator/HamrahPlanLines.mqh` reads, so the two
 * sides are one format, written down twice and pinned on both (this file's test; the indicator's L1–L4).
 *
 * ```
 * #hamrah-plans v1,<login>,<SYMBOL>,<broker day>
 * plan_id,label,side,kind,price,source
 * <card id>,LONG 10:42,LONG,E,4107.05,field
 * #end,<rows>
 * ```
 *
 * - **ASCII, CRLF, written whole** — `#end,<rows>` last, so a half-written file is never drawn (the calendar's whole-file
 *   rule, D-549). **No rows is still a file**: the envelope and `#end,0`, so "nothing is marked" and "not written yet" are
 *   two different things, and the day is still said.
 * - **The day is in the header**: the indicator draws only a file of the broker's current day, and the writer's
 *   "bytes differ" check re-stamps it at broker midnight with no mechanism of its own.
 * - **One row per price the plan has** — entry E, stop S, target T, in that order, then its two level lines C and I when
 *   he switched them on (CHART-1, `level-lines.ts`; indicator 1.03 draws them, 1.02 refuses those rows alone); a plan with no stop has no S row,
 *   and a line he switched off in «پنل پلن‌ها» has none either (UX-11 item 3, D-1067): the indicator draws each row on
 *   its own and takes a row that left the file off the chart (`PlanGone`), so the format is unchanged.
 * - **`source`** is `field` (a price he typed), or `approx` — the «≈» entry and stop a prep plan's text gives before its
 *   trigger (UX-8 A1b, D-977), for a box still empty; the indicator draws it dotted, with no change to the format.
 * - **The label** is the side and the card's own clock, `LONG 10:42` (`10:42` alone with no side): ASCII, because chart
 *   text does not render Farsi reliably (D-937), and the clock is the one he sees on the card.
 */

export const PLAN_LINES_PREFIX = 'plans_'
export const PLAN_LINES_HEAD = '#hamrah-plans v1'
export const PLAN_LINES_COLUMNS = 'plan_id,label,side,kind,price,source'
const EOL = '\r\n'

/** E/S/T the plan's three prices; C its order's price condition and I its invalidation (CHART-1, D-1128: `level-lines.ts`). */
export type PlanLineKind = 'E' | 'S' | 'T' | 'C' | 'I'
export type PlanLineSource = 'field' | 'approx'

export interface PlanLineRow {
  readonly plan_id: string
  readonly label: string
  readonly side: 'LONG' | 'SHORT' | ''
  readonly kind: PlanLineKind
  readonly price: string
  readonly source: PlanLineSource
}

export interface PlanLinesFile {
  readonly login: number
  readonly symbol: string
  readonly brokerDay: string
  readonly rows: readonly PlanLineRow[]
}

/** The plan's columns a file is written from. */
export type PlanLinesCard = Pick<Card, 'id' | 'occurred_at' | 'direction' | 'entry_price_scaled' | 'stop_price_scaled' | 'target_price_scaled' | 'body'>

/** `plans_<login>_<SYMBOL>.csv` — the login first, so two terminals' files of one symbol never meet (the D-937 reason). */
export function planLinesFileName(login: number, symbol: string): string {
  return `${PLAN_LINES_PREFIX}${String(login)}_${symbol}.csv`
}

const PRICES: readonly (readonly [PlanLineKind, 'entry_price_scaled' | 'stop_price_scaled' | 'target_price_scaled', ChartLine])[] = [
  ['E', 'entry_price_scaled', 'entry'], ['S', 'stop_price_scaled', 'stop'], ['T', 'target_price_scaled', 'target'],
]

/** The card's clock as the card shows it — the digits of the stored string, never re-read through `Date` (`clockTime`). */
const CLOCK = /^\d{4}-\d{2}-\d{2}T(\d{2}):(\d{2})/

/** A plan's label on the chart: its side and the card's own clock, `LONG 10:42` — every row of the plan carries it. */
export function planLabelOf(card: Pick<PlanLinesCard, 'occurred_at' | 'direction'>): string {
  const clock = CLOCK.exec(card.occurred_at)
  const time = clock === null ? '--:--' : `${clock[1] ?? ''}:${clock[2] ?? ''}`
  return card.direction === null ? time : `${card.direction} ${time}`
}

/** A «≈» figure of the text at the instrument's scale, or null when it is no price there (finer than its digits, say). */
function approxScaled(figure: string | null, priceScale: number): number | null {
  if (figure === null || decimalProblem(figure, priceScale) !== null) return null
  return parsePriceToScaled(figure, priceScale)
}

/**
 * The rows of one plan at its instrument's scale: one per price it has, E, S, T — a typed field first; with none, the
 * entry and stop a prep plan's text gives as «≈» (UX-8 A1b, `approx.ts`), so its lines stay on the chart before the
 * trigger, drawn dotted. A line switched off (`lines`, the plan's row of `plan_chart_lines`; all on without one) has none.
 */
export function planRowsOf(card: PlanLinesCard, priceScale: number, lines: ChartLines = ALL_LINES): PlanLineRow[] {
  const label = planLabelOf(card)
  const approx = approxFiguresOf(card.body)
  return PRICES.flatMap(([line, column, switched]) => { // a line's kind (E, S, T), not a card's
    if (!lines[switched]) return []
    const row = (scaled: number, source: PlanLineSource): PlanLineRow[] => [{ plan_id: card.id, label, side: card.direction ?? '', kind: line, price: formatScaled(scaled, priceScale), source }]
    const scaled = card[column]
    if (scaled !== null) return row(scaled, 'field')
    const near = approxScaled(line === 'E' ? approx.entry : line === 'S' ? approx.stop : null, priceScale)
    return near === null ? [] : row(near, 'approx')
  })
}

const SAFE_ID = /^[0-9A-Za-z-]{1,40}$/
const SAFE_TEXT = /^[\x20-\x2b\x2d-\x7e]+$/ // printable ASCII, no comma
const PRICE = /^[0-9]+(\.[0-9]+)?$/

/** The whole file. Throws on a field the indicator could not read — a defect here, never a row quietly dropped there. */
export function planLinesText(file: PlanLinesFile): string {
  if (!SAFE_TEXT.test(file.symbol) || !/^\d{4}-\d{2}-\d{2}$/.test(file.brokerDay) || !Number.isInteger(file.login) || file.login <= 0) {
    throw new Error(`a plans file for ${String(file.login)} ${file.symbol} ${file.brokerDay} cannot be written`)
  }
  const lines = file.rows.map((row) => {
    if (!SAFE_ID.test(row.plan_id) || !SAFE_TEXT.test(row.label) || !PRICE.test(row.price)) {
      throw new Error(`plan ${row.plan_id}: a row the indicator cannot read (${row.label} ${row.price})`)
    }
    return [row.plan_id, row.label, row.side, row.kind, row.price, row.source].join(',')
  })
  return [`${PLAN_LINES_HEAD},${String(file.login)},${file.symbol},${file.brokerDay}`, PLAN_LINES_COLUMNS, ...lines, `#end,${String(lines.length)}`]
    .map((line) => `${line}${EOL}`)
    .join('')
}

/**
 * **A file no account and instrument asks for any more, emptied** — its account archived, deleted or unbound, an
 * instrument gone: the same header and day, no rows, so the chart lets go of its lines at once instead of at broker
 * midnight (`data-integrity-reviewer`, PLAN-LINES-1). Null when the text is not a plans file: then it is left alone.
 */
export function emptiedPlanLinesText(text: string): string | null {
  const head = text.split(EOL)[0] ?? ''
  if (!head.startsWith(`${PLAN_LINES_HEAD},`) || !/^[ -~]+$/.test(head)) return null
  return [head, PLAN_LINES_COLUMNS, '#end,0'].map((line) => `${line}${EOL}`).join('')
}

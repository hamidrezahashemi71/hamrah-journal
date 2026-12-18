import { decimalProblem, parsePriceToScaled } from '../price.ts'
import { CHART_LEVELS_CEILING } from '../schemas/chart-level.ts'

/**
 * **His levels, read from what he types or pastes** (CHART-1, D-1126; `specs\plans\CHART-1_PLAN.md` §2.1). Pure: no clock,
 * no store — the panel parses a paste at once, and the server's write takes only what this returned.
 *
 * One line, one result. His example is a two-column table copied from a page («قیمت ⇥ معنی»); the same table copied from
 * a rendered view carries a blank line between every row — both read the same.
 *
 * - **The price part** is the line's start up to the first TAB, else the first `|`, else the first ` · ` — each taken only
 *   when what stands before it is a whole price expression — else the price expression the line starts with.
 *   **Numbers are read only from it**: «آخرین تست 3612.00» or «RN 3600» in a meaning is never a level.
 * - **A price expression**: `P` (a line) · `P – P` (a zone: `-`, `–`, `—` or `−` between; its edges sorted) ·
 *   `P / P [/ P …]` (each its own line; the meaning split on ` / ` into as many parts when the counts match, else each
 *   takes the whole meaning). Persian `۰–۹` and Arabic-Indic `٠–٩` digits read as Latin and «٫» as the point; «٬» and
 *   the commas of a thousands group (`3,640.50`, `1,234,567`) are dropped; any other comma is the decimal point, as in
 *   every price box of the journal (`shared/price.ts`).
 * - **Each price at the symbol's own `price_scale`** (C4: XAUUSD is 100 on one broker and 1000 on another) — finer than it
 *   is refused, never rounded (`decimalProblem`). From here on a price is a scaled integer.
 * - **The meaning** is the rest as typed: every run of white space or control characters one space (a third column's TAB
 *   too), its edges trimmed, ZWNJ and his digits kept. What only joins it to the price («3640.50 - سقف») is not part of it.
 *
 * **A line with content is never dropped silently** (scope-warden's never-cut): it is `levels`, a `heading` (no digit at
 * all — a table's head «سطح ⇥ معنی»), or `unread` with its reason, which the panel shows under the line it keeps in the
 * box. Only a blank line leaves no result. A line is read whole or not at all — never half its levels.
 */

/** What the file of one symbol may carry at once — today's levels and the kept ones (§2.1's ceiling; the write's own). */
export const LEVELS_CEILING = CHART_LEVELS_CEILING

/** The longest meaning a level keeps (0089's CHECK) — counted in characters, as SQLite's `length()` counts them. */
export const LABEL_MAX = 120

/** A level as read: one price, or a zone's two edges; its meaning; the kind it starts with. */
export interface ParsedLevel {
  readonly price_scaled: number
  /** A zone's upper edge; null for a line. */
  readonly upper_scaled: number | null
  readonly label: string
  /** `ZONE` for two prices, none for one — his to change; it sets only the colour and the line's style. */
  readonly kind: 'ZONE' | null
}

/** Why a line was not read — the panel words each (FARSI_COPY_REVIEW §157 rows 6–9 and 37). */
export type UnreadReason =
  | { readonly reason: 'noPrice' }
  | { readonly reason: 'finer'; readonly decimals: number }
  | { readonly reason: 'sameEdges' }
  | { readonly reason: 'tooMany'; readonly max: number }
  | { readonly reason: 'longLabel'; readonly max: number }

/** One line with content, as read. `line` counts from 1, blank lines included; `text` is the line as he wrote it. */
export type LineReading =
  | { readonly line: number; readonly text: string; readonly read: 'levels'; readonly levels: readonly ParsedLevel[] }
  | { readonly line: number; readonly text: string; readonly read: 'heading' }
  | ({ readonly line: number; readonly text: string; readonly read: 'unread' } & UnreadReason)

export interface ParseOptions {
  /** The symbol's multiplier (`instruments.price_scale`). */
  readonly priceScale: number
  /** How many more levels the symbol's file can take. Default: the ceiling. */
  readonly room?: number
}

const LINE_BREAK = /\r\n|\r|\n|\u2028|\u2029/u
/** Invisible marks a copied right-to-left table puts around a number — never part of a price. */
const MARK = String.raw`\u061c\u200b\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff`
const MARKS = new RegExp(`[${MARK}]`, 'gu')
const LEADING = new RegExp(String.raw`^[\s${MARK}]+`, 'u')
const BLANK = new RegExp(String.raw`^[\s\u200c${MARK}]*$`, 'u')
const ANY_DIGIT = /[0-9\u0660-\u0669\u06f0-\u06f9]/u

/** One character for one character, so a place in the read text is the same place in his: digits, «٫», «٬». */
function latinOf(text: string): string {
  return text.replace(/[\u0660-\u0669\u066b\u066c\u06f0-\u06f9]/gu, (char) => {
    const code = char.charCodeAt(0)
    if (code >= 0x06f0) return String(code - 0x06f0)
    if (code <= 0x0669) return String(code - 0x0660)
    return code === 0x066b ? '.' : ','
  })
}

/** A thousands group with its fraction, or of three groups and more — its commas dropped. */
const GROUPED = String.raw`\d{1,3}(?:,\d{3})+\.\d+|\d{1,3}(?:,\d{3}){2,}`
const P = String.raw`(?:${GROUPED}|\d+(?:[.,]\d+)?)`
const DASH = String.raw`[-\u2013\u2014\u2212]`
const ZONE = new RegExp(String.raw`^(${P})\s*${DASH}\s*(${P})`, 'u')
const SLASHES = new RegExp(String.raw`^${P}(?:\s*/\s*${P})+`, 'u')
const ONE = new RegExp(`^${P}`, 'u')
const EACH = new RegExp(P, 'gu')
const IS_GROUPED = new RegExp(`^(?:${GROUPED})$`, 'u')
/** A number that goes on where the expression stopped: `4.100` of «4.100,50», `2026.10` of «2026.10.05». */
const GOES_ON = /^[.,]?\d/u
/** What joins a price to its meaning when nothing separates them. */
const JOINER = /^[\s,\u060c:;\u061b\-\u2013\u2014\u2212|\u00b7]+/u

interface Expression {
  /** Its prices as written (Latin). */
  readonly prices: readonly string[]
  readonly zone: boolean
  /** Where it ends in the text it was read from. */
  readonly end: number
}

/**
 * The price expression `text` (already Latin) starts with, or null — null too when its last number goes on after it: half
 * a number is another price, and no shorter expression is tried in its place (D-1212, `data-integrity-reviewer`).
 */
function expressionAt(text: string): Expression | null {
  const found = longestAt(text)
  return found === null || GOES_ON.test(text.slice(found.end)) ? null : found
}

function longestAt(text: string): Expression | null {
  const zone = ZONE.exec(text)
  if (zone !== null) return { prices: [zone[1] ?? '', zone[2] ?? ''], zone: true, end: zone[0].length }
  const slashes = SLASHES.exec(text)
  if (slashes !== null) return { prices: slashes[0].match(EACH) ?? [], zone: false, end: slashes[0].length }
  const one = ONE.exec(text)
  return one === null ? null : { prices: [one[0]], zone: false, end: one[0].length }
}

/** `part` as one whole price expression (white space and marks around it aside), or null. */
function wholeExpression(part: string): Expression | null {
  const trimmed = part.replace(MARKS, '').trim()
  const found = expressionAt(trimmed)
  return found !== null && found.end === trimmed.length ? found : null
}

const SEPARATORS = ['\t', '|', ' \u00b7 '] as const

/** The line as its price expression and the meaning after it, or null when no price starts it. */
function split(latin: string, own: string): { readonly found: Expression; readonly meaning: string } | null {
  for (const separator of SEPARATORS) {
    const at = latin.indexOf(separator)
    const found = at === -1 ? null : wholeExpression(latin.slice(0, at))
    if (found !== null) return { found, meaning: own.slice(at + separator.length) }
  }
  const lead = latin.length - latin.replace(LEADING, '').length
  const found = expressionAt(latin.slice(lead))
  return found === null ? null : { found, meaning: own.slice(lead + found.end).replace(JOINER, '') }
}

/** The meaning as kept: no control character or lone surrogate (the file could not carry one), one space per run. */
function meaningOf(text: string): string {
  return text
    .replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/gu, '\ufffd')
    // eslint-disable-next-line no-control-regex -- the control characters are exactly what the meaning may not keep
    .replace(/[\s\u0000-\u001f\u007f-\u009f]+/gu, ' ')
    .trim()
}

const characters = (text: string): number => [...text].length

/** A price as written, at the scale: its scaled integer, or why it is not one. */
function scaledOf(written: string, priceScale: number): number | UnreadReason {
  const plain = IS_GROUPED.test(written) ? written.replaceAll(',', '') : written
  const problem = decimalProblem(plain, priceScale)
  if (problem !== null) return problem.problem === 'tooPrecise' ? { reason: 'finer', decimals: problem.decimals } : { reason: 'noPrice' }
  const scaled = parsePriceToScaled(plain, priceScale)
  return scaled > 0 ? scaled : { reason: 'noPrice' }
}

/** The levels of one line, or why it has none. */
function levelsOf(latin: string, own: string, priceScale: number): readonly ParsedLevel[] | UnreadReason {
  const parts = split(latin, own)
  if (parts === null) return { reason: 'noPrice' }
  const scaled: number[] = []
  for (const written of parts.found.prices) {
    const value = scaledOf(written, priceScale)
    if (typeof value !== 'number') return value
    scaled.push(value)
  }
  const meaning = meaningOf(parts.meaning)
  if (parts.found.zone) {
    const [a = 0, b = 0] = scaled
    if (a === b) return { reason: 'sameEdges' }
    if (characters(meaning) > LABEL_MAX) return { reason: 'longLabel', max: LABEL_MAX }
    return [{ price_scaled: Math.min(a, b), upper_scaled: Math.max(a, b), label: meaning, kind: 'ZONE' }]
  }
  const pieces = meaning.split(/\s+\/\s+/u)
  const labels = scaled.length > 1 && pieces.length === scaled.length ? pieces : scaled.map(() => meaning)
  if (labels.some((label) => characters(label) > LABEL_MAX)) return { reason: 'longLabel', max: LABEL_MAX }
  return scaled.map((price, index) => ({ price_scaled: price, upper_scaled: null, label: labels[index] ?? meaning, kind: null }))
}

/**
 * **Every line he gave, read**, in his order. A line's levels count against `room` in that order: the first line that
 * would pass it is `tooMany`, and so is every line with a price after it — what reaches the chart is always the start
 * of what he pasted.
 */
export function parseLevels(text: string, options: ParseOptions): LineReading[] {
  let room = options.room ?? LEVELS_CEILING
  const readings: LineReading[] = []
  text.split(LINE_BREAK).forEach((own, index) => {
    if (BLANK.test(own)) return
    const line = index + 1
    if (!ANY_DIGIT.test(own)) {
      readings.push({ line, text: own, read: 'heading' })
      return
    }
    const levels = levelsOf(latinOf(own), own, options.priceScale)
    if ('reason' in levels) {
      readings.push({ line, text: own, read: 'unread', ...levels })
      return
    }
    if (levels.length > room) {
      room = 0
      readings.push({ line, text: own, read: 'unread', reason: 'tooMany', max: LEVELS_CEILING })
      return
    }
    room -= levels.length
    readings.push({ line, text: own, read: 'levels', levels })
  })
  return readings
}

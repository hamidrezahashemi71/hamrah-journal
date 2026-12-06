import type { MarkRange } from '../../../shared/search/match.ts'

/** The longest snippet, «…» included (D12). */
export const SNIPPET_LONGEST = 160

/** How much of the text before the first match a cut snippet keeps, so the match reads in its sentence. */
const LEAD = 40

const ELLIPSIS = '…'

export interface Snippet {
  readonly text: string
  readonly marks: readonly MarkRange[]
}

/** A line break drawn as a space: one unit for one, so every offset after it holds. */
const flat = (text: string): string => text.replace(/[\r\n]/g, ' ')

const isLow = (unit: number): boolean => unit >= 0xdc00 && unit <= 0xdfff

/** Never between the two halves of a pair: an index on a low surrogate moves `by` one. */
function onAPoint(text: string, at: number, by: 1 | -1): number {
  return at > 0 && at < text.length && isLow(text.charCodeAt(at)) ? at + by : at
}

/**
 * **A row's line: at most 160 units of the item's own text, around its first match** (SEARCH-1 D12; D-1175) — pure. A text
 * that fits is whole. A longer one is cut at a space on each side it is cut, «…» drawn there; the marks move with it,
 * sorted and disjoint, clipped to what is shown. With no mark — an item matched by a field, a tag or a ref — it is the
 * text's start.
 */
export function snippetOf(text: string, ranges: readonly MarkRange[]): Snippet {
  const line = flat(text)
  if (line.length <= SNIPPET_LONGEST) return { text: line, marks: ranges }
  const first = ranges[0]?.start ?? 0
  let start = onAPoint(line, Math.max(0, first - LEAD), 1)
  if (start > 0) {
    const space = line.indexOf(' ', start)
    if (space !== -1 && space < first) start = space + 1
  }
  const room = SNIPPET_LONGEST - (start > 0 ? 1 : 0) - 1
  let end = Math.min(line.length, start + room)
  if (end < line.length) {
    const space = line.lastIndexOf(' ', end)
    if (space > start && space >= (ranges[0]?.end ?? 0)) end = space
    end = onAPoint(line, end, -1)
  }
  const lead = start > 0 ? ELLIPSIS : ''
  const tail = end < line.length ? ELLIPSIS : ''
  const shift = lead.length - start
  const marks = ranges
    .filter((range) => range.end > start && range.start < end)
    .map((range) => ({ start: Math.max(range.start, start) + shift, end: Math.min(range.end, end) + shift }))
  return { text: `${lead}${line.slice(start, end)}${tail}`, marks }
}

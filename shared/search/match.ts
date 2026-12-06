import { foldForMatch, foldMapped } from './fold.ts'
import { tagKeyOf, type SearchTerms } from './terms.ts'

/**
 * Between an item's fields: no fold removes it and no term can hold it (`terms.ts` splits on it), so no term spans two
 * fields — a symbol «EURUSD» and a timeframe «M1» never make «sdm1» (data-integrity-reviewer m3).
 */
export const FIELD_SEPARATOR = '\u001f'

/** One item, as the match reads it. */
export interface Haystack {
  /** Its own text — the words its snippet shows, and the only field its marks are for. */
  readonly text: string
  /** Its other fields, each matched apart (a symbol, a timeframe, a mentor, a play's name …). */
  readonly fields: readonly string[]
  /** Its tags' names. */
  readonly tags: readonly string[]
  /** The refs it IS or NAMES — its own column, and those its text names (`refsIn`) — each compared whole. */
  readonly refs: readonly string[]
}

/** A matched run of its text, in the text as he wrote it: `[start, end)` in UTF-16 units. */
export interface MarkRange {
  readonly start: number
  readonly end: number
}

export interface ItemMatch {
  readonly matched: boolean
  /** Sorted, disjoint; empty when the item matched by a field, a tag or a ref alone. */
  readonly ranges: readonly MarkRange[]
}

const NO_MATCH: ItemMatch = { matched: false, ranges: [] }

/**
 * **The one matching rule** (SEARCH-1 D3; D-1174) — pure; the server's, and the page's should it ever match locally. Every
 * term must match (AND, any order): a word anywhere in the item's words, folded; a tag term by a tag's key or by «#x» as
 * written; a ref by equality with one of the item's refs. Nothing to match matches nothing.
 */
export function matchItem(haystack: Haystack, terms: SearchTerms): ItemMatch {
  if (terms.words.length + terms.tags.length + terms.refs.length === 0) return NO_MATCH
  const words = [haystack.text, ...haystack.fields].map(foldForMatch).join(FIELD_SEPARATOR)
  if (!terms.words.every((word) => words.includes(word))) return NO_MATCH
  const keys = haystack.tags.map(tagKeyOf)
  if (!terms.tags.every((term) => keys.some((key) => key.includes(term.tag)) || words.includes(term.written))) return NO_MATCH
  if (!terms.refs.every((ref) => haystack.refs.includes(ref))) return NO_MATCH
  return { matched: true, ranges: rangesIn(haystack.text, [...terms.words, ...terms.tags.map((term) => term.written)]) }
}

/** Every run of the text that a folded needle covers, back in the original — merged where two touch or overlap. */
export function rangesIn(text: string, needles: readonly string[]): MarkRange[] {
  const { folded, starts, ends } = foldMapped(text)
  const found: MarkRange[] = []
  for (const needle of needles) {
    if (needle === '') continue
    for (let at = folded.indexOf(needle); at !== -1; at = folded.indexOf(needle, at + needle.length)) {
      found.push({ start: starts[at] ?? 0, end: ends[at + needle.length - 1] ?? 0 })
    }
  }
  found.sort((one, other) => one.start - other.start || one.end - other.end)
  const merged: MarkRange[] = []
  for (const range of found) {
    const last = merged.at(-1)
    if (last !== undefined && range.start <= last.end) merged[merged.length - 1] = { start: last.start, end: Math.max(last.end, range.end) }
    else merged.push(range)
  }
  return merged
}

import { CardRefSchema } from '../card-ref/ref.ts'
import { foldForMatch } from './fold.ts'

/** At most this many terms are read; the rest of the query is not (D3). */
export const MOST_TERMS = 8

/** A term shorter than this, folded, is dropped: one letter matches nearly everything (D3). */
export const SHORTEST_TERM = 2

/** `#x` where x is not a ref (D3). */
export interface TagTerm {
  /** x as a tag's name compares it (`tagKeyOf`) — an item carrying a tag whose key holds it matches. */
  readonly tag: string
  /** «#x» folded as written — an item whose own words hold it matches too (his written hashtags, `#NoTrade`). */
  readonly written: string
}

/** **What he typed, read as terms** — every one of them must match, in any order (AND). */
export interface SearchTerms {
  /** Matched anywhere in an item's own words, folded (`foldForMatch`). */
  readonly words: readonly string[]
  readonly tags: readonly TagTerm[]
  /** Refs, upper-cased — matched by equality only, never as a substring (data-integrity-reviewer M2). */
  readonly refs: readonly string[]
  /** He typed something, and no term of two folded characters is left — the page asks for more. */
  readonly tooShort: boolean
}

/** A tag's name as `#x` compares it: folded, `_` and `-` out — «#سر_صبح», «#سرصبح» and «سر صبح» are one. */
export const tagKeyOf = (name: string): string => foldForMatch(name).replace(/[_-]/g, '')

/** Spaces and control characters split terms: no term holds the field separator (U+001F, `match.ts`). */
const isSplit = (char: string): boolean => (char.codePointAt(0) ?? 0) < 0x20 || /\s/.test(char)

/**
 * **A query, read** (SEARCH-1 D3; D-1174). Split on spaces. A term that is a ref — with or without «#», in any case — is a
 * ref (`N-7K3QM`): a ref grows on a clash (`N-7K3QM` → `N-7K3QMX`), so only equality can tell the two apart. Any other
 * `#x` is a tag term. Everything else is a word. A term under two folded characters is dropped; at most eight are kept.
 */
export function searchTermsOf(query: string): SearchTerms {
  const raw = [...query].map((char) => (isSplit(char) ? ' ' : char)).join('').split(' ').filter((term) => term !== '')
  const words: string[] = []
  const tags: TagTerm[] = []
  const refs: string[] = []
  let kept = 0
  for (const term of raw) {
    if (kept === MOST_TERMS) break
    const bare = term.startsWith('#') ? term.slice(1) : term
    const ref = bare.toUpperCase()
    if (CardRefSchema.safeParse(ref).success) {
      refs.push(ref)
    } else if (term.startsWith('#')) {
      const tag = tagKeyOf(bare)
      if (tag.length < SHORTEST_TERM) continue
      tags.push({ tag, written: foldForMatch(term) })
    } else {
      const word = foldForMatch(term)
      if (word.length < SHORTEST_TERM) continue
      words.push(word)
    }
    kept += 1
  }
  return { words, tags, refs, tooShort: kept === 0 && raw.length > 0 }
}

/** Whether the query leaves anything to match. */
export const hasTerms = (terms: SearchTerms): boolean => terms.words.length + terms.tags.length + terms.refs.length > 0

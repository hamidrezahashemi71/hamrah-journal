import { segmentsOf, type Marks, type Style } from './marks.ts'

/**
 * **«عکس 2» in a card's text, found** (UX-12 item 5, D-1113) — a reference to one of the card's numbered pictures, as he
 * already writes them: the pictures' word, then optional spaces, then Latin digits («عکس 1», «عکس1)», «(عکس2)»,
 * "Image 3"). Pure: the words are the language packs' and are handed in (C14), every installed pack's at once — he writes
 * «عکس 2» with the English interface on too.
 *
 * Not a reference: the second number of «عکس 1 و 2»; a number above the card's pictures; Persian digits (numerals stay
 * Latin, UX rule 5); the word inside a longer word — joined by a zero-width non-joiner too («به‌عکس»).
 */
export interface PictureRef {
  readonly start: number
  readonly end: number
  /** The picture's number, from one. */
  readonly n: number
}

const escaped = (word: string): string => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

export function pictureRefsIn(text: string, words: readonly string[], count: number): PictureRef[] {
  if (words.length === 0 || count === 0) return []
  // Letters, digits, marks, the underscore and the zero-width non-joiner belong to a word; a space of either kind may follow it.
  const pattern = new RegExp(`(?<![\\p{L}\\p{N}\\p{M}_\\u200c])(?:${words.map(escaped).join('|')})[ \\u00a0]*([1-9][0-9]*)(?![\\p{L}\\p{N}\\p{M}_])`, 'giu')
  return [...text.matchAll(pattern)].flatMap((match) => {
    const n = Number(match[1])
    return n <= count ? [{ start: match.index, end: match.index + match[0].length, n }] : []
  })
}

/** A piece of the text: a reference's (`n`, whole) or what is between two (`n` null), each with its marked runs. */
export interface LinkedSegment {
  readonly n: number | null
  readonly runs: readonly { readonly text: string; readonly style: Style }[]
}

/**
 * **The text cut at its references, each piece in its marked runs** — a mark that crosses a reference's edge keeps its
 * style on both sides. Every piece's runs, joined, ARE the text: the read screen counts his marks' offsets in what is
 * drawn (`read-screen/selection.ts`), so a link wraps characters and never adds or drops one.
 */
export function linkedSegmentsOf(text: string, marks: Marks | null, refs: readonly PictureRef[]): LinkedSegment[] {
  const runs = segmentsOf(text, marks)
  const cut = (from: number, to: number): LinkedSegment['runs'] => {
    const out: { text: string; style: Style }[] = []
    let at = 0
    for (const run of runs) {
      const [start, end] = [Math.max(at, from), Math.min(at + run.text.length, to)]
      if (start < end) out.push({ text: run.text.slice(start - at, end - at), style: run.style })
      at += run.text.length
    }
    return out
  }
  const out: LinkedSegment[] = []
  let at = 0
  for (const ref of refs) {
    if (ref.start > at) out.push({ n: null, runs: cut(at, ref.start) })
    out.push({ n: ref.n, runs: cut(ref.start, ref.end) })
    at = ref.end
  }
  if (at < text.length) out.push({ n: null, runs: cut(at, text.length) })
  return out
}

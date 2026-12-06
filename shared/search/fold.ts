/**
 * **Text as the journal's searches compare it** (SEARCH-1 D2; D-1174). It was `client/app/locale/fold.ts` — Settings'
 * search (UX-6B), the lesson library's (MENTOR-1A) and the tag menu's (UX-13A) — and is now shared, so the server's search
 * folds exactly as the page does. ONE table, read per code point:
 * - lower case — `toLowerCase` of the one code point, never the locale's, never the whole string's (a final «Σ», an «İ»
 *   that becomes two units: a whole-string walk could disagree with this one and misplace a mark);
 * - the letters he types two ways are one: «ي» «ى» → «ی», «ك» → «ک», «أ» «إ» «ٱ» «آ» → «ا», «ة» «ۀ» → «ه», «ؤ» → «و» —
 *   «ئ» and «ء» stay letters of their own;
 * - Persian and Arabic-Indic digits are Latin, «٫» is «.» and «٬» is «,» — the digits as the AI parser reads them
 *   (`latinDigits`, a test pins that the two agree);
 * - gone: the harakat (U+064B–U+065F, U+0670), the tatweel (U+0640), the zero-width marks (U+200B–U+200F, the half-space
 *   among them), the bidi controls (U+202A–U+202E, U+2066–U+2069) and the BOM — none is a letter he means.
 *
 * Built by code point, never as literals of other scripts' digits (`no-locale-digits.test.ts`).
 */

/** The letters and signs read as another (D2's table). */
const READ_AS: ReadonlyMap<number, string> = new Map([
  [0x064a, '\u06cc'], [0x0649, '\u06cc'], // ي ى → ی
  [0x0643, '\u06a9'], // ك → ک
  [0x0623, '\u0627'], [0x0625, '\u0627'], [0x0671, '\u0627'], [0x0622, '\u0627'], // أ إ ٱ آ → ا
  [0x0629, '\u0647'], [0x06c0, '\u0647'], // ة ۀ → ه
  [0x0624, '\u0648'], // ؤ → و
  [0x066b, '.'], [0x066c, ','], // ٫ ٬
])

/** The two digit runs read as 0–9: Persian (U+06F0) and Arabic-Indic (U+0660). */
const DIGIT_ZEROS = [0x06f0, 0x0660] as const

const within = (point: number, from: number, to: number): boolean => point >= from && point <= to

/** The code points that are no letter he means. */
const isRemoved = (point: number): boolean =>
  within(point, 0x064b, 0x065f) || point === 0x0670 || point === 0x0640
  || within(point, 0x200b, 0x200f) || within(point, 0x202a, 0x202e) || within(point, 0x2066, 0x2069) || point === 0xfeff

/** One code point, folded: '' when it is removed. */
function foldPoint(char: string): string {
  const point = char.codePointAt(0) ?? 0
  if (isRemoved(point)) return ''
  const zero = DIGIT_ZEROS.find((first) => within(point, first, first + 9))
  if (zero !== undefined) return String(point - zero)
  return READ_AS.get(point) ?? char.toLowerCase()
}

/**
 * **A text folded, with where each of its units came from** — `starts[i]` and `ends[i]`: the original code point's span
 * that gave the folded unit `i`, so a match in the folded text marks the same letters in what he wrote.
 */
export interface Folded {
  readonly folded: string
  readonly starts: readonly number[]
  readonly ends: readonly number[]
}

/** The ONE walk: every fold below is this, spaces either collapsed to one (and trimmed) or all gone. */
function walk(text: string, spaces: 'one' | 'none'): Folded {
  let folded = ''
  const starts: number[] = []
  const ends: number[] = []
  let space: number | null = null
  let at = 0
  for (const char of text) {
    const start = at
    at += char.length
    if (!isRemoved(char.codePointAt(0) ?? 0) && /\s/.test(char)) {
      if (spaces === 'one' && folded !== '') space ??= start
      continue
    }
    const out = foldPoint(char)
    if (out === '') continue
    if (space !== null) {
      folded += ' '
      starts.push(space)
      ends.push(start)
      space = null
    }
    folded += out
    for (let unit = 0; unit < out.length; unit += 1) {
      starts.push(start)
      ends.push(at)
    }
  }
  return { folded, starts, ends }
}

/** The contract the lessons', Settings' and the tag menu's searches have always read: folded, runs of space one, trimmed. */
export const foldForSearch = (text: string): string => walk(text, 'one').folded

/**
 * The same with **every space gone** — he writes «می‌روم», «می روم» and «میروم» for one word, and with the half-space and the
 * space both out of the comparison any of them finds the other two. Its price, accepted (D2, scope-warden): a term may
 * match across a word boundary — «ab cd» holds «bc».
 */
export const foldForMatch = (text: string): string => walk(text, 'none').folded

/** `foldForMatch`, with each folded unit's span in the original — the marks' map. The same walk, so never a different text. */
export const foldMapped = (text: string): Folded => walk(text, 'none')

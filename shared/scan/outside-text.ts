/**
 * **Text from outside the journal: the bound, the characters, and how a piece of it is repeated back to him** (SCAN-2, D-1264) —
 * pure, and shared with whatever reads such text next (SCAN-3's log). Nothing here throws, whatever the text holds.
 */

/** The whole paste, or the whole file. */
export const OUTSIDE_MAX_BYTES = 8 * 1024

/** A refusal's whole sentence, in characters as SQLite counts them (`plan_inbox.refusal`, 0098). */
export const REFUSAL_MAX = 300
/** One piece of his text inside a refusal. */
const PIECE_MAX = 40

/** At most `OUTSIDE_MAX_BYTES` of UTF-8. The length is asked first: a text with more UTF-16 units than that is longer in bytes. */
export const withinBound = (text: string): boolean => text.length <= OUTSIDE_MAX_BYTES && new TextEncoder().encode(text).length <= OUTSIDE_MAX_BYTES

/** The lines of a text, whatever ends them (CRLF, LF, CR), without a byte-order mark, each without its outer spaces and tabs. */
export const linesOf = (text: string): string[] => text.replace(/^\uFEFF/, '').split(/\r\n|\n|\r/).map((line) => line.replace(/^[ \t]+|[ \t]+$/g, ''))

/** Printable ASCII and the space, alone: a Persian digit or a look-alike letter is refused, never converted. */
export const isPlainAscii = (text: string): boolean => /^[\x20-\x7e]*$/.test(text)

/**
 * What no text of his may hold, in either language: a control (C0, DEL, C1), a line or paragraph separator, a mark that turns
 * the direction of what follows, half a surrogate pair. The half-space (ZWNJ) is a letter's business in Farsi, and stays.
 */
// eslint-disable-next-line no-control-regex -- the rule IS "no control character"
const FORBIDDEN = /[\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u2028-\u202e\u2066-\u2069\p{Cs}]/u
const EVERY_FORBIDDEN = new RegExp(FORBIDDEN.source, 'gu')
export const hasForbidden = (text: string): boolean => FORBIDDEN.test(text)

/** The first `max` characters, never half of one; a cut is shown by «…», inside the bound. */
export function cutTo(text: string, max: number): string {
  const characters = Array.from(text)
  return characters.length <= max ? text : `${characters.slice(0, max - 1).join('')}…`
}

/** **A piece of outside text as a refusal repeats it**: every forbidden character replaced by «�», and cut short. */
export const pieceOf = (text: string): string => cutTo(text.replace(EVERY_FORBIDDEN, '\uFFFD'), PIECE_MAX)

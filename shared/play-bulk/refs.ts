import { CardRefSchema } from '../card-ref/ref.ts'

/**
 * **The card codes in a pasted list, as he keeps it** (SETUP-BULK-1, D-1189; ruled 2026-12-02 11:16: "the paste takes his list
 * as he keeps it") — day heads, commas, line breaks and words are passed over, capitals do not matter, a code twice counts once.
 *
 * `refsIn`'s shape and its rule of where a code can start (`shared/card-ref/ref.ts`), with the `#` optional: in a chat the `#`
 * says "this is a code", here the whole field is codes. So a play's name (`ABCD-60`) is not read — the letter before the
 * hyphen stands inside a word — nor is anything inside a link.
 *
 * `ignored` holds what has the shape and is no code (`T-AB1`, a digit short, an O for a 0): said in a quiet line, never
 * guessed, never sent.
 */
export interface PastedRefs {
  readonly refs: readonly string[]
  readonly ignored: readonly string[]
}

const CODE_LIKE = /(?<![0-9A-Za-z_#/&=?.-])#?([A-Za-z]-[0-9A-Za-z]{3,})/g

export function pastedRefs(text: string): PastedRefs {
  const found = [...new Set([...text.matchAll(CODE_LIKE)].map((match) => (match[1] ?? '').toUpperCase()))]
  const isCode = (token: string): boolean => CardRefSchema.safeParse(token).success
  return { refs: found.filter(isCode), ignored: found.filter((token) => !isCode(token)) }
}

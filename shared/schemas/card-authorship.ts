import { z } from 'zod'

import { LocalDaySchema } from './primitives.ts'

/**
 * **Who wrote an `#analysis` or a `#note`, and where a pasted one was copied from** — migration 0025, session UX-4
 * (D-467 …). Four columns, in a file of their own because `card.ts` sits two lines under the ~250 rule.
 *
 * None of them is money, a link or a broker fact: no balance term, P/L term or statistic reads them.
 */

/**
 * **`AI`, or null for "mine".** Two states by the owner's ruling (2026-10-12, D-467) — a stated exception to §6's
 * "a blank is never an answer": the journal has one writer, so the marked case is the exception and a blank reads as
 * his. What a later reader may claim from a null is therefore "not marked AI", and nothing stronger.
 */
export const AuthorSchema = z.enum(['AI'])
export type Author = z.infer<typeof AuthorSchema>

export const AUTHOR_LABEL_MAX = 24

/**
 * Which AI, in his words — `Claude`. Counted in characters as SQLite's `length()` counts them, and refused a space at
 * either end, so this and 0025's `author_label_is_short` take exactly the same strings (the D-466 N1 rule).
 */
export const AuthorLabelSchema = z.string().refine(
  (label) => {
    const characters = Array.from(label).length
    // No NUL: SQLite's `length()` stops counting at one, so the table could not measure such a label (reviewer's N1).
    return characters >= 1 && characters <= AUTHOR_LABEL_MAX && !label.startsWith(' ') && !label.endsWith(' ') && !label.includes('\u0000')
  },
  `expected 1 to ${String(AUTHOR_LABEL_MAX)} characters, with no space at either end`,
)

/** His two, which a form sends and a copy carries. */
export const AUTHOR_COLUMNS = ['author', 'author_label'] as const

/**
 * **Where a pasted card was copied from — the server's two**, written once by the paste and by nothing else: absent
 * from both request schemas and from the repository's UPDATE (D-087's two places).
 *
 * A **snapshot, not a link** (D-468): the source account's name as it was and the source card's day. A foreign key
 * would have to survive the source's soft delete, its destruction fifteen seconds later, its account's cascade and a
 * restore's insert order across accounts — for one quiet line. A renamed account leaves the old name here, which is
 * what it was called when the copy was made.
 */
export const COPY_ORIGIN_COLUMNS = ['copied_from_account', 'copied_from_day'] as const

export const AUTHORSHIP_COLUMNS = [...AUTHOR_COLUMNS, ...COPY_ORIGIN_COLUMNS] as const

/** The four as a kind's payload declares them (`card-kinds/analysis.ts`, `note.ts`). */
export const AUTHORSHIP_PAYLOAD = {
  author: AuthorSchema.nullable().default(null),
  author_label: AuthorLabelSchema.nullable().default(null),
  copied_from_account: z.string().min(1).nullable().default(null),
  copied_from_day: LocalDaySchema.nullable().default(null),
}

/**
 * **A label names an AI, and a copy names both halves of where it came from** — `author_label_names_an_ai` and
 * `copied_from_names_both` (0025), as sentences. Neither names a kind: which kinds carry the columns is the
 * registry's to say, and `CardSchema` reads it there.
 */
export function assertAuthorship(
  row: { author: Author | null; author_label: string | null; copied_from_account: string | null; copied_from_day: string | null },
  ctx: z.RefinementCtx,
): void {
  if (row.author_label !== null && row.author === null) {
    ctx.addIssue({ code: 'custom', path: ['author_label'], message: 'a label names an AI: it needs the author set to AI' })
  }
  if ((row.copied_from_account === null) !== (row.copied_from_day === null)) {
    ctx.addIssue({ code: 'custom', path: ['copied_from_day'], message: 'a copy names the account and the day it came from, or neither' })
  }
}

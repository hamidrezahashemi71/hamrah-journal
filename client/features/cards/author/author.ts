import { AUTHOR_LABEL_MAX, AuthorSchema, type Author } from '../../../../shared/schemas/card-authorship.ts'

/**
 * **The form's two boxes as the two columns** (UX-4, D-467) — pure, so the rule that keeps the table's CHECK from ever
 * being met is a tested function and not a habit of two forms.
 *
 * "Me" is nothing stored, and takes the label with it: `author_label_names_an_ai` refuses a label beside no author,
 * so switching back from AI sends **both** as null. A label of only spaces is no label.
 */
export interface AuthorColumns {
  author: Author | null
  author_label: string | null
}

export function authorColumns(author: Author | null, label: string): AuthorColumns {
  if (author === null) return { author: null, author_label: null }
  const trimmed = label.trim()
  return { author, author_label: trimmed === '' ? null : trimmed }
}

/** What a select or a stored draft said, as an author — anything that is not a known one is "me" (a draft is untrusted). */
export function asAuthor(value: string | undefined): Author | null {
  const parsed = AuthorSchema.safeParse(value)
  return parsed.success ? parsed.data : null
}

/** A label as the box may hold it: no longer than the column takes, counted the way the table counts. */
export function clampLabel(value: string): string {
  return Array.from(value.replaceAll('\u0000', '')).slice(0, AUTHOR_LABEL_MAX).join('')
}

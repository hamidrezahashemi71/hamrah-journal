import { AI_SOURCE_NAME_MAX, type AiSource } from '../../../../shared/schemas/ai-source.ts'
import { AuthorSchema, type Author } from '../../../../shared/schemas/card-authorship.ts'

/**
 * **The form's two selects as the two columns** (UX-4, D-467; the second a list since SET-1, D-506) — pure, so the
 * rule that keeps the table's CHECK from ever being met is a tested function and not a habit of two forms.
 *
 * "Me" is nothing stored, and takes the source with it: `author_source_names_an_ai` refuses a source beside no
 * author, so switching back from AI sends **both** as null. No source chosen is no source: `AI`, unnamed.
 */
export interface AuthorColumns {
  author: Author | null
  author_source_id: string | null
}

export function authorColumns(author: Author | null, source: string): AuthorColumns {
  if (author === null) return { author: null, author_source_id: null }
  return { author, author_source_id: source === '' ? null : source }
}

/**
 * **The sources the select offers**: every one he has not hidden, in the list's order — and the one the card already
 * names even when it is hidden, so opening an old card never drops who wrote it.
 */
export function offeredSources<Source extends Pick<AiSource, 'id' | 'hidden'>>(sources: readonly Source[], current: string): Source[] {
  return sources.filter((source) => source.hidden === 0 || source.id === current)
}

/** What a select or a stored draft said, as an author — anything that is not a known one is "me" (a draft is untrusted). */
export function asAuthor(value: string | undefined): Author | null {
  const parsed = AuthorSchema.safeParse(value)
  return parsed.success ? parsed.data : null
}

/** A new source's name as the box may hold it: no longer than the column takes, counted the way the table counts. */
export function clampLabel(value: string): string {
  return Array.from(value.replaceAll('\u0000', '')).slice(0, AI_SOURCE_NAME_MAX).join('')
}

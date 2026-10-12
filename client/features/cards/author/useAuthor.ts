import { useState } from 'react'

import type { Author } from '../../../../shared/schemas/card-authorship.ts'
import type { Card } from '../../../../shared/schemas/card.ts'
import { asAuthor, authorColumns, type AuthorColumns } from './author.ts'

/**
 * **A form's author, as state** (UX-4) — the two selects, what they send, and what a draft keeps of them. One hook so
 * the two forms that carry an author hold the same four lines each and neither restates the rule in `author.ts`.
 *
 * `source` is the id of a row of the Settings list (SET-1), or `''` for none. It is held as picked: a draft restored
 * after the source was deleted still holds its id, and the card's save then says so in words (`card-refusals.ts`).
 */
export interface AuthorState {
  author: Author | null
  source: string
  setAuthor: (author: Author | null) => void
  setSource: (source: string) => void
  /** The two columns for the payload. */
  columns: AuthorColumns
  /** The boxes as typed, for the draft — and what they were when the form opened, so an untouched form keeps none. */
  draft: Record<string, string>
  baseline: Record<string, string>
  restore: (values: Record<string, string>) => void
}

export function useAuthor(card: Card | undefined): AuthorState {
  const [author, setAuthor] = useState<Author | null>(card?.author ?? null)
  const [source, setSource] = useState(card?.author_source_id ?? '')

  return {
    author,
    source,
    setAuthor,
    setSource,
    columns: authorColumns(author, source),
    draft: { author: author ?? '', author_source_id: source },
    baseline: { author: card?.author ?? '', author_source_id: card?.author_source_id ?? '' },
    restore: (values) => {
      setAuthor(asAuthor(values.author))
      setSource(values.author_source_id ?? '')
    },
  }
}

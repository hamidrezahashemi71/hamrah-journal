import { useState } from 'react'

import type { Author } from '../../../../shared/schemas/card-authorship.ts'
import type { Card } from '../../../../shared/schemas/card.ts'
import { asAuthor, authorColumns, clampLabel, type AuthorColumns } from './author.ts'

/**
 * **A form's author, as state** (UX-4) — the two boxes, what they send, and what a draft keeps of them. One hook so
 * the two forms that carry an author hold the same four lines each and neither restates the rule in `author.ts`.
 */
export interface AuthorState {
  author: Author | null
  label: string
  setAuthor: (author: Author | null) => void
  setLabel: (label: string) => void
  /** The two columns for the payload. */
  columns: AuthorColumns
  /** The boxes as typed, for the draft — and what they were when the form opened, so an untouched form keeps none. */
  draft: Record<string, string>
  baseline: Record<string, string>
  restore: (values: Record<string, string>) => void
}

export function useAuthor(card: Card | undefined): AuthorState {
  const [author, setAuthor] = useState<Author | null>(card?.author ?? null)
  const [label, setLabel] = useState(card?.author_label ?? '')

  return {
    author,
    label,
    setAuthor,
    setLabel: (next) => { setLabel(clampLabel(next)) },
    columns: authorColumns(author, label),
    draft: { author: author ?? '', author_label: label },
    baseline: { author: card?.author ?? '', author_label: card?.author_label ?? '' },
    restore: (values) => {
      setAuthor(asAuthor(values.author))
      setLabel(clampLabel(values.author_label ?? ''))
    },
  }
}

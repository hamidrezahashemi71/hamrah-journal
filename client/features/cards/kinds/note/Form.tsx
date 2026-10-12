import { useState } from 'react'

import { useWords } from '../../../../app/locale/useWords.ts'
import { AuthorField } from '../../author/AuthorField.tsx'
import { useAuthor } from '../../author/useAuthor.ts'
import { BodyField } from '../../CardFields.tsx'
import { CardFormFrame } from '../../CardFormFrame.tsx'
import { CARDS_WORDS } from '../../locale/index.ts'
import { FORM_LEVEL, fieldErrors } from '../../validation.ts'
import type { CardFormProps, CardPayload } from '../types.ts'

/**
 * Anything else worth keeping about the day. `body`, and — since UX-4 — who wrote it; and because the payload is
 * built from what the schema declares rather than from the row, a Note cannot accidentally send
 * a timeframe or a money column. The server would refuse it (D-020) and the DB after that; this
 * is simply the first of the three layers that agree.
 */
export function NoteForm({
  card,
  day,
  definition,
  images,
  draftKey,
  onSubmit,
  onCancel,
}: CardFormProps) {
  const [body, setBody] = useState(card?.body ?? '')
  const author = useAuthor(card)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const words = useWords(CARDS_WORDS).fields

  function buildPayload(): CardPayload | null {
    const payload = { body, ...author.columns }
    const found = fieldErrors(definition.schema, payload)
    setErrors(found)
    return Object.keys(found).length === 0 ? payload : null
  }

  return (
    <CardFormFrame
      card={card}
      day={day}
      definition={definition}
      {...(images !== undefined ? { images } : {})}
      {...(errors[FORM_LEVEL] !== undefined ? { formError: errors[FORM_LEVEL] } : {})}
      buildPayload={buildPayload}
      onSubmit={onSubmit}
      onCancel={onCancel}
      // The kind's own fields, for the draft: raw strings as typed, never the parsed payload. The
      // frame stores and restores them without learning what they are (see `draft.ts`).
      draftKey={draftKey}
      draftValues={{ body, ...author.draft }}
      baselineValues={{ body: card?.body ?? '', ...author.baseline }}
      onRestoreDraft={(values) => {
        setBody(values.body ?? '')
        author.restore(values)
      }}
    >
      <BodyField
        value={body}
        onChange={setBody}
        label={words.note}
        autoFocus
        {...(errors.body !== undefined ? { error: errors.body } : {})}
      />
      <AuthorField state={author} {...(errors.author_source_id !== undefined ? { error: errors.author_source_id } : {})} />
    </CardFormFrame>
  )
}

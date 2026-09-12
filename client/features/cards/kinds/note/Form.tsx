import { useState } from 'react'

import { BodyField } from '../../CardFields.tsx'
import { CardFormFrame } from '../../CardFormFrame.tsx'
import { FORM_LEVEL, fieldErrors } from '../../validation.ts'
import type { CardFormProps, CardPayload } from '../types.ts'

/**
 * Anything else worth keeping about the day. One column, `body` — and because the payload is
 * built from what the schema declares rather than from the row, a Note cannot accidentally send
 * a timeframe or a money column. The server would refuse it (D-020) and the DB after that; this
 * is simply the first of the three layers that agree.
 */
export function NoteForm({ card, day, definition, images, onSubmit, onCancel }: CardFormProps) {
  const [body, setBody] = useState(card?.body ?? '')
  const [errors, setErrors] = useState<Record<string, string>>({})

  function buildPayload(): CardPayload | null {
    const payload = { body }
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
    >
      <BodyField
        value={body}
        onChange={setBody}
        label="Note"
        autoFocus
        {...(errors.body !== undefined ? { error: errors.body } : {})}
      />
    </CardFormFrame>
  )
}

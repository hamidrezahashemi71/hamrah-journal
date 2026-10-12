import { useState } from 'react'

import type { Timeframe } from '../../../../../shared/schemas/primitives.ts'
import { AuthorField } from '../../author/AuthorField.tsx'
import { useAuthor } from '../../author/useAuthor.ts'
import { BodyField, TimeframeField } from '../../CardFields.tsx'
import { CardFormFrame } from '../../CardFormFrame.tsx'
import { asTimeframe, FORM_LEVEL, fieldErrors } from '../../validation.ts'
import type { CardFormProps, CardPayload } from '../types.ts'

/**
 * Chart reading: what the market is doing. Its columns are `body`, `timeframe` and — since UX-4 — who wrote it,
 * which is what `AnalysisPayloadSchema` declares; that schema is also what judges them below, so the messages shown
 * here are not a second copy of the rules (D-046). Where a pasted card was copied from is the server's, and is not sent.
 */
export function AnalysisForm({
  card,
  day,
  definition,
  images,
  draftKey,
  onSubmit,
  onCancel,
}: CardFormProps) {
  const [body, setBody] = useState(card?.body ?? '')
  const [timeframe, setTimeframe] = useState<Timeframe | null>(card?.timeframe ?? null)
  const author = useAuthor(card)
  const [errors, setErrors] = useState<Record<string, string>>({})

  function buildPayload(): CardPayload | null {
    const payload = { body, timeframe, ...author.columns }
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
      // The kind's own fields, for the draft. `timeframe` goes in as a string and comes back
      // through `asTimeframe`, which refuses anything the schema does not declare — a draft is
      // untrusted input like any other (see `draft.ts`).
      draftKey={draftKey}
      draftValues={{ body, timeframe: timeframe ?? '', ...author.draft }}
      baselineValues={{ body: card?.body ?? '', timeframe: card?.timeframe ?? '', ...author.baseline }}
      onRestoreDraft={(values) => {
        setBody(values.body ?? '')
        setTimeframe(asTimeframe(values.timeframe))
        author.restore(values)
      }}
    >
      <BodyField
        value={body}
        onChange={setBody}
        autoFocus
        {...(errors.body !== undefined ? { error: errors.body } : {})}
      />
      <TimeframeField
        value={timeframe}
        onChange={setTimeframe}
        {...(errors.timeframe !== undefined ? { error: errors.timeframe } : {})}
      />
      <AuthorField state={author} {...(errors.author_source_id !== undefined ? { error: errors.author_source_id } : {})} />
    </CardFormFrame>
  )
}

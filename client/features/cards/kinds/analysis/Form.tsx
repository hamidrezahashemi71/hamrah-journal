import { useState } from 'react'

import type { Timeframe } from '../../../../../shared/schemas/primitives.ts'
import { BodyField, TimeframeField } from '../../CardFields.tsx'
import { CardFormFrame } from '../../CardFormFrame.tsx'
import { asTimeframe, FORM_LEVEL, fieldErrors } from '../../validation.ts'
import type { CardFormProps, CardPayload } from '../types.ts'

/**
 * Chart reading: what the market is doing. Its columns are `body` and `timeframe`, which is what
 * `AnalysisPayloadSchema` declares — and that schema is also what judges them below, so the
 * messages shown here are not a second copy of the rules (D-046).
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
  const [errors, setErrors] = useState<Record<string, string>>({})

  function buildPayload(): CardPayload | null {
    const payload = { body, timeframe }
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
      draftValues={{ body, timeframe: timeframe ?? '' }}
      baselineValues={{ body: card?.body ?? '', timeframe: card?.timeframe ?? '' }}
      onRestoreDraft={(values) => {
        setBody(values.body ?? '')
        setTimeframe(asTimeframe(values.timeframe))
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
    </CardFormFrame>
  )
}

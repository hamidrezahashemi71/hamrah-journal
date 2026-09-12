import { useState } from 'react'

import type { Timeframe } from '../../../../../shared/schemas/primitives.ts'
import { BodyField, TimeframeField } from '../../CardFields.tsx'
import { CardFormFrame } from '../../CardFormFrame.tsx'
import { asTimeframe, FORM_LEVEL, fieldErrors } from '../../validation.ts'
import type { CardFormProps, CardPayload } from '../types.ts'

/**
 * The entry itself — what was taken and why, never what it earned.
 *
 * Structurally the same fields as Analysis today, and deliberately its own file: the two kinds
 * mean different things and will diverge (a Trade wants direction and risk long before an
 * Analysis does). Sharing a component now would buy a few lines and cost the "one folder per
 * kind" recipe the moment either changes (ARCHITECTURE.md §3, D-040).
 */
export function TradeForm({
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
      // The kind's own fields, for the draft — raw strings, restored through `asTimeframe` so a
      // stale or edited draft cannot set a value the schema does not declare.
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

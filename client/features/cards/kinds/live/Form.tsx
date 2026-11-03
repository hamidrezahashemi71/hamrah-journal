import { useState } from 'react'

import { useWords } from '../../../../app/locale/useWords.ts'
import { BodyField } from '../../CardFields.tsx'
import { CardFormFrame } from '../../CardFormFrame.tsx'
import { FORM_LEVEL, fieldErrors } from '../../validation.ts'
import type { CardFormProps, CardPayload } from '../types.ts'
import { LIVE_KIND_WORDS } from './locale/index.ts'
import styles from './Form.module.css'

/**
 * **His text on a #live** (LIVE-1; D-360: "only text and images, on every kind"). Edit only — the journal makes a #live
 * (`entry: 'automatic'`), so no picker or digit opens this for a new card. The payload is `body` alone: its time and
 * its trade are the moment the journal filed, and the server refuses any change to them by name (`refuseSyncOnlyEdit`).
 * His first save here is what makes it his — no longer a draft (P5). Images come through the frame, like every kind's.
 */
export function LiveForm({ card, day, definition, images, draftKey, onSubmit, onCancel }: CardFormProps) {
  const [body, setBody] = useState(card?.body ?? '')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const words = useWords(LIVE_KIND_WORDS)

  function buildPayload(): CardPayload | null {
    const payload = { body }
    const found = fieldErrors(definition.schema.pick({ body: true }), payload)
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
      draftKey={draftKey}
      draftValues={{ body }}
      baselineValues={{ body: card?.body ?? '' }}
      onRestoreDraft={(values) => { setBody(values.body ?? '') }}
    >
      <p className={styles.muted}>{words.locked}</p>
      <BodyField value={body} onChange={setBody} label={words.note} autoFocus {...(errors.body !== undefined ? { error: errors.body } : {})} />
    </CardFormFrame>
  )
}

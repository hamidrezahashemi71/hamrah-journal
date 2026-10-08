import { useState } from 'react'

import { formatMinor } from '../../../../../shared/money.ts'
import { ticketNumber } from '../../../../../shared/schemas/primitives.ts'
import { useWords } from '../../../../app/locale/useWords.ts'
import { brokerStampText } from '../../broker-facts/brokerFacts.ts'
import { BROKER_FACTS_WORDS } from '../../broker-facts/locale/index.ts'
import { BodyField } from '../../CardFields.tsx'
import { CardFormFrame } from '../../CardFormFrame.tsx'
import { FORM_LEVEL, fieldErrors } from '../../validation.ts'
import type { CardFormProps, CardPayload } from '../types.ts'
import { BALANCE_KIND_WORDS } from './locale/index.ts'
import styles from './View.module.css'

/**
 * **His text on a deposit or a withdrawal** (owner's ruling, day 23B-5: "only text and images, on every kind", D-360).
 * Edit only — a `#balance` is written by a sync (`entry: 'sync-only'`), so no picker or digit opens this for a new card.
 * The payload is `body` alone; amount, ticket and the broker's stamp are a read-out, never a box, and the server refuses
 * any change to them by name (`refuseSyncOnlyEdit`). Images come through the frame, like every kind's.
 */
export function BalanceForm({ card, day, definition, images, currency, draftKey, onSubmit, onCancel }: CardFormProps) {
  const [body, setBody] = useState(card?.body ?? '')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const words = useWords(BALANCE_KIND_WORDS)
  const broker = useWords(BROKER_FACTS_WORDS)

  function buildPayload(): CardPayload | null {
    const payload = { body }
    // Only the field he edits is judged: the broker's three are the stored row's, and not his to send.
    const found = fieldErrors(definition.schema.pick({ body: true }), payload)
    setErrors(found)
    return Object.keys(found).length === 0 ? payload : null
  }

  const figures: [string, string | null][] = [
    [words.amount, card?.amount_minor == null ? null : `${formatMinor(card.amount_minor)} ${currency}`],
    [words.ticket, card?.mt5_ticket == null ? null : ticketNumber(card.mt5_ticket)],
    [broker.brokerTime, card?.mt5_broker_time == null ? null : brokerStampText(card.mt5_broker_time)],
  ]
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
      <div className={styles.readout} aria-live="polite">
        {figures.map(([label, value]) =>
          value === null ? null : (
            <span key={label} className={styles.part}>
              <span className={styles.label}>{label}</span>
              <span className={styles.value} dir="ltr">{value}</span>
            </span>
          ),
        )}
      </div>
      <p className={styles.muted}>{words.locked}</p>
      <BodyField
        value={body}
        onChange={setBody}
        label={words.note}
        autoFocus
        {...(errors.body !== undefined ? { error: errors.body } : {})}
      />
    </CardFormFrame>
  )
}

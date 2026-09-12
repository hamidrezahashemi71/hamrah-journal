import { useState } from 'react'

import { formatMinorForInput, parseMoneyToMinor } from '../../../../../shared/money.ts'
import { BodyField, MoneyField } from '../../CardFields.tsx'
import { CardFormFrame } from '../../CardFormFrame.tsx'
import { FORM_LEVEL, fieldErrors } from '../../validation.ts'
import type { CardFormProps, CardPayload } from '../types.ts'
import styles from './Form.module.css'

/**
 * The only kind that moves the balance — and so the only form where a wrong number is a wrong
 * account balance for every day after it (SPEC.md §4).
 *
 * Three things are load-bearing here:
 *
 * 1. **Seeded with `formatMinorForInput`, never `formatMinor`** (D-037). The display formatter
 *    groups thousands — `10,000.00` — which `parseMoneyToMinor` rejects, so a card saved and
 *    reopened would refuse to save a second time. That has already happened once, on the account
 *    form; this is the same trap one screen over.
 * 2. **Money is text all the way to `parseMoneyToMinor`.** No `type="number"`, no `parseFloat`,
 *    no float arithmetic anywhere on the path (CLAUDE.md rule 1).
 * 3. **Profit and loss are separate non-negative magnitudes.** The sign lives in which column it
 *    is, which is what makes the balance a plain sum of two columns — so a loss typed as `-50`
 *    is refused by the schema rather than quietly stored as a negative profit.
 */
export function ResultForm({
  card,
  day,
  definition,
  images,
  draftKey,
  onSubmit,
  onCancel,
}: CardFormProps) {
  const [body, setBody] = useState(card?.body ?? '')
  const [profit, setProfit] = useState(() => seedAmount(card?.profit_minor))
  const [loss, setLoss] = useState(() => seedAmount(card?.loss_minor))
  const [errors, setErrors] = useState<Record<string, string>>({})

  function buildPayload(): CardPayload | null {
    const parsedProfit = parseAmount(profit)
    const parsedLoss = parseAmount(loss)

    // Text that is not money at all never reaches the schema — the schema only ever sees an
    // integer, so this is the one message that cannot come from it. It comes from the shared
    // parser instead, rather than being written a second time here (D-022).
    const unparseable: Record<string, string> = {}
    if (parsedProfit.error !== undefined) unparseable.profit_minor = parsedProfit.error
    if (parsedLoss.error !== undefined) unparseable.loss_minor = parsedLoss.error
    if (Object.keys(unparseable).length > 0) {
      setErrors(unparseable)
      return null
    }

    const payload = { body, profit_minor: parsedProfit.minor, loss_minor: parsedLoss.minor }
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
      /*
       * **The money goes into the draft exactly as typed — `"125.5"`, never `12550`.**
       *
       * This is D-037 one level over. Drafting the *parsed* minor value would mean restoring it
       * through a formatter, and the display formatter groups thousands (`10,000.00`) which
       * `parseMoneyToMinor` then refuses. Storing the raw box contents sidesteps the whole
       * question: what comes back is what he typed, half-finished (`125.`) included.
       */
      draftKey={draftKey}
      draftValues={{ body, profit, loss }}
      baselineValues={{
        body: card?.body ?? '',
        profit: seedAmount(card?.profit_minor),
        loss: seedAmount(card?.loss_minor),
      }}
      onRestoreDraft={(values) => {
        setBody(values.body ?? '')
        setProfit(values.profit ?? '')
        setLoss(values.loss ?? '')
      }}
    >
      <div className={styles.money}>
        <MoneyField
          label="Profit"
          value={profit}
          onChange={setProfit}
          autoFocus
          {...(errors.profit_minor !== undefined ? { error: errors.profit_minor } : {})}
        />
        <MoneyField
          label="Loss"
          value={loss}
          onChange={setLoss}
          {...(errors.loss_minor !== undefined ? { error: errors.loss_minor } : {})}
        />
      </div>

      <BodyField
        value={body}
        onChange={setBody}
        {...(errors.body !== undefined ? { error: errors.body } : {})}
      />
    </CardFormFrame>
  )
}

/**
 * What an existing amount looks like in an editable field. **`formatMinorForInput`** — see the
 * note above; `formatMinor` here is the D-037 bug.
 */
function seedAmount(minor: number | null | undefined): string {
  return minor === null || minor === undefined ? '' : formatMinorForInput(minor)
}

/**
 * A blank amount means zero.
 *
 * A result is a profit or a loss, rarely both, so requiring `0.00` in the other box would be a
 * keystroke charged on every entry the journal exists to make fast. Blank is the only value this
 * form interprets; everything else goes through the shared parser untouched.
 */
function parseAmount(input: string): { minor: number; error?: string } {
  if (input.trim() === '') return { minor: 0 }
  try {
    return { minor: parseMoneyToMinor(input) }
  } catch (cause: unknown) {
    return { minor: 0, error: cause instanceof Error ? cause.message : `Not a money value: ${input}` }
  }
}

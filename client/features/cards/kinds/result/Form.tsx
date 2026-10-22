import { useId, useState } from 'react'

import { formatMinorForInput, parseMoneyToMinor } from '../../../../../shared/money.ts'
import { useWords } from '../../../../app/locale/useWords.ts'
import { ExitWhyChips, exitWhyColumn, openingExitWhy } from '../../../exit-why/ExitWhy.tsx'
import { BrokerFactsReadout } from '../../broker-facts/BrokerFacts.tsx'
import { BodyField, MoneyField } from '../../CardFields.tsx'
import { CardFormFrame } from '../../CardFormFrame.tsx'
import { CARDS_WORDS } from '../../locale/index.ts'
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
  currency,
}: CardFormProps) {
  const [body, setBody] = useState(card?.body ?? '')
  const [profit, setProfit] = useState(() => seedAmount(card?.profit_minor))
  const [loss, setLoss] = useState(() => seedAmount(card?.loss_minor))
  // GREEN-3 C (D-682): why he closed it — held as the chip's word, `''` for none, so a draft keeps it.
  const [exitWhy, setExitWhy] = useState(() => openingExitWhy(card))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const words = useWords(CARDS_WORDS)
  const netId = useId()

  function buildPayload(): CardPayload | null {
    // Text that is not money at all never reaches the schema — the schema only ever sees an
    // integer, so this is the one message that cannot come from it. Whether a box reads is the
    // shared parser's question (D-022); the locale only says the answer in the language in force.
    const unparseable: Record<string, string> = {}
    const profitRefusal = words.refuse.money(profit)
    const lossRefusal = words.refuse.money(loss)
    if (profitRefusal !== null) unparseable.profit_minor = profitRefusal
    if (lossRefusal !== null) unparseable.loss_minor = lossRefusal
    if (Object.keys(unparseable).length > 0) {
      setErrors(unparseable)
      return null
    }

    const payload = { body, profit_minor: amountOf(profit), loss_minor: amountOf(loss), exit_why: exitWhyColumn(exitWhy) }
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
      draftValues={{ body, profit, loss, exitWhy }}
      baselineValues={{
        body: card?.body ?? '',
        profit: seedAmount(card?.profit_minor),
        loss: seedAmount(card?.loss_minor),
        exitWhy: openingExitWhy(card),
      }}
      onRestoreDraft={(values) => {
        setBody(values.body ?? '')
        setProfit(values.profit ?? '')
        setLoss(values.loss ?? '')
        setExitWhy(values.exitWhy ?? openingExitWhy(card))
      }}
    >
      <div className={styles.money}>
        <MoneyField
          label={words.result.profit}
          describedBy={netId}
          value={profit}
          onChange={setProfit}
          autoFocus
          {...(errors.profit_minor !== undefined ? { error: errors.profit_minor } : {})}
        />
        <MoneyField
          label={words.result.loss}
          describedBy={netId}
          value={loss}
          onChange={setLoss}
          {...(errors.loss_minor !== undefined ? { error: errors.loss_minor } : {})}
        />
      </div>
      {/* Which figure the boxes want — once, under both (14f, D-223). */}
      <p className={styles.net} id={netId}>
        {words.result.netHint}
      </p>
      {/* What the closing deal said, on a result the day sync wrote (23B-1d) — shown, never a box. */}
      <BrokerFactsReadout facts={card} currency={currency} />
      <ExitWhyChips value={exitWhy} onChange={setExitWhy} />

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
 * form interprets; everything else goes through the shared parser untouched — and only once
 * `refuse.money` has said it reads.
 */
function amountOf(input: string): number {
  if (input.trim() === '') return 0
  return parseMoneyToMinor(input)
}

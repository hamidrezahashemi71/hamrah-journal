import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'

import type { NoRRow } from '../../../shared/schemas/completion.ts'
import { formatMinor } from '../../../shared/money.ts'
import { useErrorText, useWords } from '../../app/locale/useWords.ts'
import { Button, Field, TextInput, useToast } from '../../design/index.ts'
import { signedR } from '../cards/kinds/trade/outcome/excursionText.ts'
import strip from '../cards/deletion/UndoDeleteStrip.module.css'
import { typeRisk, untypeRisk } from './api.ts'
import { COMPLETION_WORDS } from './locale/index.ts'
import { previewOf, secondsLeftOf, stripEndsAt } from './noR.ts'
import styles from './Completion.module.css'

/** What a press left — the row's typed risk — and when its strip ends. */
export interface Typed {
  readonly card_id: string
  readonly risk_minor: number
  readonly r_hundredths: number
  readonly at: string
  readonly endsAt: number
}

/**
 * **The money box** (PLAYS-1C; his PLAYS-1B Q3): the risk in the account's money, the R it gives under the box as he
 * types («= −1.20R», `previewOf` — the export's own rounding), «ثبت» or Enter. Nothing is sent but an amount above 0.
 * A failed press says why in a toast and the text stays (UX rule 4).
 */
export function TypedRiskBox({ accountId, currency, row, onTyped }: {
  readonly accountId: string
  readonly currency: string
  readonly row: NoRRow
  readonly onTyped: (typed: Typed) => void
}) {
  const words = useWords(COMPLETION_WORDS).noR
  const errorText = useErrorText()
  const say = useToast()
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [refused, setRefused] = useState(false) // a press with no amount: said inline, as the field's error
  const preview = previewOf(text, row.net_minor)
  const submit = async (): Promise<void> => {
    if (busy) return
    if (preview.status !== 'r') {
      setRefused(true)
      return
    }
    setBusy(true)
    try {
      const answer = await typeRisk(accountId, { card_id: row.card_id, risk_minor: preview.risk_minor })
      if (answer.risk_typed_at === null) throw new Error('the press was answered with no moment')
      onTyped({ card_id: row.card_id, risk_minor: preview.risk_minor, r_hundredths: preview.r_hundredths, at: answer.risk_typed_at, endsAt: stripEndsAt(Date.now()) })
    } catch (cause) {
      say({ key: 'typed-risk', tone: 'error', text: words.failed(errorText(cause, '')) })
    } finally {
      setBusy(false)
    }
  }
  // The R as he types; no amount yet, the rule in words — and after a press with none, the same words as the field's error.
  const error = refused && preview.status !== 'r' ? words.invalid : null
  const note = preview.status === 'r' ? words.preview(signedR(preview.r_hundredths)) : preview.status === 'invalid' && error === null ? words.invalid : null
  return (
    <form className={styles.box} data-no-r-box onSubmit={(event) => { event.preventDefault(); void submit() }}>
      <Field label={words.label(currency)} {...(note === null ? {} : { note: <span data-no-r-preview>{note}</span> })} {...(error === null ? {} : { error })}>
        {({ id, describedBy, invalid }) => (
          <TextInput
            id={id} name={`risk-${row.card_id}`} aria-describedby={describedBy} invalid={invalid} inputMode="decimal" autoComplete="off" dir="ltr"
            value={text} placeholder="50.00" onChange={(event) => { setText(event.target.value); setRefused(false) }}
          />
        )}
      </Field>
      <Button variant="primary" size="sm" type="submit" disabled={busy}>{words.save}</Button>
    </form>
  )
}

/**
 * **Fifteen seconds to take it back** — the deletion strip's look (P5, `UndoDeleteStrip`'s sheet, as «تریگر زد» wears it):
 * «ریسک 50.00 USD ثبت شد · N ثانیه», «برگرداندن» its primary, × to close. Then the risk is final (his Q3); the server
 * refuses the undo after its own window (`shared/typed-risk.ts`).
 */
export function TypedRiskStrip({ accountId, currency, typed, onUndone, onClosed }: {
  readonly accountId: string
  readonly currency: string
  readonly typed: Typed
  readonly onUndone: () => void
  readonly onClosed: () => void
}) {
  const words = useWords(COMPLETION_WORDS).noR
  const errorText = useErrorText()
  const say = useToast()
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = window.setInterval(() => { setNow(Date.now()) }, 250)
    return () => { window.clearInterval(timer) }
  }, [])
  const left = secondsLeftOf(typed.endsAt, now)
  useEffect(() => { if (left === 0) onClosed() }, [left, onClosed])
  const takeBack = async (): Promise<void> => {
    try {
      await untypeRisk(accountId, typed.card_id)
      say({ key: 'typed-risk', tone: 'info', text: words.untyped })
      onUndone()
    } catch (cause) {
      say({ key: 'typed-risk', tone: 'error', text: words.undoFailed(errorText(cause, '')) })
      onClosed()
    }
  }
  return createPortal(
    <div className={strip.strip} data-typed-risk-strip>
      <p className={strip.text} role="status">{words.strip(`${formatMinor(typed.risk_minor)} ${currency}`, left)}</p>
      <Button variant="primary" size="sm" onClick={() => { void takeBack() }}>{words.undo}</Button>
      <Button variant="ghost" size="sm" aria-label={words.dismiss} onClick={onClosed}>×</Button>
    </div>,
    document.body,
  )
}

import { useState } from 'react'

import { formatMinor } from '../../../shared/money.ts'
import { formatScaled } from '../../../shared/price.ts'
import { fillConfirmationOf } from '../../../shared/fill-confirms-instrument.ts'
import type { Instrument } from '../../../shared/schemas/instrument.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Button, Field, TextInput } from '../../design/index.ts'
import { refusalOf } from '../cards/risk/format.ts'
import { confirmInstrumentFromFill, type FillConfirmRefusal } from './api.ts'
import { EMPTY_FILL_DRAFT, readFillDraft, type FillDraft, type FillDraftField } from './fillDraft.ts'
import { TERMINAL_WORDS } from './locale/index.ts'
import styles from './TerminalPage.module.css'

/**
 * **Confirming an instrument from a real fill** (day 20, `#/terminal`).
 *
 * ## Why this control exists at all
 *
 * The control beside it asks the terminal to confirm its own specification, and **on his broker that can
 * never succeed**: Alpari's `symbol_info` derives 1000 from its tick pair and 10000 from its contract
 * size, so the journal refuses it and goes on refusing it (D-259). A specification can contradict itself.
 * A payment cannot. So this is the one route by which the row can ever record that its figures were
 * checked — and what checked them.
 *
 * **It changes no figure, exactly like the other one.** All it records is that `10000` has now been paid
 * out, plus the fill that paid it, so a later reader can go and look. The server re-asserts the login
 * against the live terminal and re-does the arithmetic before writing; nothing computed here is trusted.
 */

function useFillWords() {
  return useWords(TERMINAL_WORDS).spec.fill
}

type FillWords = ReturnType<typeof useFillWords>

interface ConfirmFromFillProps {
  readonly instrument: Instrument
  /**
   * The login the terminal is on, from the reading this screen already has — **never typed**. The server
   * asserts it again against a fresh `account_info()`, so this is a proposal and not an authority.
   * `null` when no terminal answered, and then the form is not offered at all: there would be nothing to
   * assert the claim against.
   */
  readonly login: number | null
  readonly onConfirmed: () => void
}

export function ConfirmFromFill({ instrument, login, onConfirmed }: ConfirmFromFillProps) {
  const words = useFillWords()
  const stored = fillConfirmationOf(instrument)

  return (
    // Scoped by symbol exactly as `InstrumentSpec` scopes its own section: with two rows, `words.title`
    // alone was two landmarks with one accessible name (day 22). No new string.
    <section className={styles.section} aria-label={`${words.title} — ${instrument.symbol}`}>
      <h3 className={styles.heading}>{words.title}</h3>

      {stored !== null && (
        <p className={styles.muted} data-fill-confirmation="stored">
          {words.confirmed}{' '}
          {words.storedBy(stored.ticket, String(stored.login))} —{' '}
          {words.stored(
            formatScaled(stored.open_price_scaled, instrument.price_scale),
            formatScaled(stored.close_price_scaled, instrument.price_scale),
            formatScaled(stored.volume_lots_hundredths, 100),
            formatMinor(stored.profit_minor),
          )}
        </p>
      )}

      <p className={styles.muted}>{words.note}</p>

      {login === null ? (
        <p className={styles.absent} role="status">{words.needsTerminal}</p>
      ) : (
        <FillForm instrument={instrument} login={login} onConfirmed={onConfirmed} />
      )}
    </section>
  )
}

/** The five boxes. Separate so the section above it renders without owning any draft state. */
function FillForm({ instrument, login, onConfirmed }: ConfirmFromFillProps & { readonly login: number }) {
  const words = useFillWords()
  const [draft, setDraft] = useState<FillDraft>(EMPTY_FILL_DRAFT)
  const [badField, setBadField] = useState<FillDraftField | null>(null)
  const [refused, setRefused] = useState<FillConfirmRefusal | null>(null)
  const [saving, setSaving] = useState(false)

  const set = (field: FillDraftField) => (value: string) => {
    setDraft({ ...draft, [field]: value })
    // The refusal belonged to what was in the boxes a moment ago. Keeping it on screen while he edits
    // would have him reading a verdict about a fill he has already changed.
    setBadField(null)
    setRefused(null)
  }

  function submit() {
    const read = readFillDraft(draft, instrument.price_scale, login)
    if (!read.ok) {
      setBadField(read.field)
      return
    }

    setSaving(true)
    setBadField(null)
    setRefused(null)
    confirmInstrumentFromFill(instrument.symbol, read.fill)
      .then((result) => {
        if (result.ok) onConfirmed()
        else setRefused(result.refusal)
      })
      .catch((cause: unknown) => {
        setRefused({ reason: 'other', error: cause instanceof Error ? cause.message : String(cause) })
      })
      .finally(() => { setSaving(false) })
  }

  return (
    <>
      <div className={styles.fillForm}>
        <Field label={words.ticket} {...(badField === 'ticket' ? { error: words.notATicket } : {})}>
          {({ id, describedBy, invalid }) => (
            <TextInput
              id={id}
              aria-describedby={describedBy}
              invalid={invalid}
              dir="ltr"
              inputMode="numeric"
              name="fill_ticket"
              value={draft.ticket}
              onChange={(event) => { set('ticket')(event.target.value) }}
            />
          )}
        </Field>

        {([
          ['volume', 100],
          ['open', instrument.price_scale],
          ['close', instrument.price_scale],
        ] as const).map(([field, scale]) => (
          <Field key={field} label={words[field]} {...errorIf(decimalError(draft[field], scale, badField === field, words))}>
            {({ id, describedBy, invalid }) => (
              <TextInput
                id={id}
                aria-describedby={describedBy}
                invalid={invalid}
                dir="ltr"
                inputMode="decimal"
                name={`fill_${field}`}
                value={draft[field]}
                onChange={(event) => { set(field)(event.target.value) }}
              />
            )}
          </Field>
        ))}

        <Field
          label={words.profit}
          hint={words.profitHint}
          {...(badField === 'profit' ? { error: words.notMoney } : {})}
        >
          {({ id, describedBy, invalid }) => (
            <TextInput
              id={id}
              aria-describedby={describedBy}
              invalid={invalid}
              dir="ltr"
              inputMode="decimal"
              name="fill_profit"
              value={draft.profit}
              onChange={(event) => { set('profit')(event.target.value) }}
            />
          )}
        </Field>
      </div>

      <Button variant="secondary" size="sm" disabled={saving} onClick={submit}>
        {words.confirm}
      </Button>

      {refused !== null && (
        <p className={styles.error} role="alert" data-fill-refusal={refused.reason}>
          {refusalText(refused, words)}
        </p>
      )}
    </>
  )
}

/** `exactOptionalPropertyTypes` forbids passing `error: undefined`, so an absent error is an absent key. */
function errorIf(message: string | undefined): { error?: string } {
  return message === undefined ? {} : { error: message }
}

/**
 * A box that will not read, worded from the **fact** rather than from the parser's English (D-164) — so
 * the Farsi screen never shows a sentence translated out of another sentence. It is shown only once he
 * has pressed, because a half-typed `4146.` is not a mistake yet (D-097's lesson, the other way round).
 */
function decimalError(text: string, scale: number, pressed: boolean, words: FillWords): string | undefined {
  if (!pressed) return undefined
  const found = refusalOf(text, scale)
  if (found === null) return words.notNumber
  return found.problem === 'tooPrecise' ? words.tooPrecise(found.decimals) : words.notNumber
}

/**
 * Each refusal names the two numbers that disagree — `instrument-spec.ts`'s rule, and the reason this
 * call does not go through `unwrap`: the arithmetic has to arrive as numbers to be shown as numbers.
 *
 * The discriminant is `reason`, as `SpecRefusal`'s is, and not `kind`: `kind` is this codebase's word
 * for a card kind, and `no-restricted-syntax` is right to stop a `switch` on one outside the registry.
 */
function refusalText(refusal: FillConfirmRefusal, words: FillWords) {
  switch (refusal.reason) {
    case 'comparison':
      return refusal.comparison.refusals.some((one) => one.reason === 'no-price-distance')
        ? words.flat
        : words.disagrees(formatMinor(refusal.comparison.predictedMinor), formatMinor(refusal.comparison.reportedMinor))
    case 'wrong-account':
      return words.wrongAccount(String(refusal.terminalLogin), String(refusal.claimedLogin))
    case 'already-proved-by-a-fill':
      return words.alreadyProved(refusal.fill.ticket)
    case 'terminal':
      return words.needsTerminal
    case 'other':
      return refusal.error
  }
}

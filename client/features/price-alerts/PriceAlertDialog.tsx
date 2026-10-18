import { useState, type FormEvent } from 'react'

import { definitionFor } from '../../../shared/instrument-definition.ts'
import { decimalProblem, decimalsFor } from '../../../shared/price.ts'
import { PRICE_ALERT_DIRECTIONS, PRICE_ALERT_NOTE_MAX, type PriceAlertDirection } from '../../../shared/schemas/price-alert.ts'
import type { Instrument } from '../../../shared/schemas/instrument.ts'
import type { PriceAlertRefusal } from '../../../server/http/price-alert-routes.ts'
import { useErrorText, useWords } from '../../app/locale/useWords.ts'
import { Button, Dialog, Field, Select, TextInput } from '../../design/index.ts'
import { COMMON_WORDS } from '../../design/locale/index.ts'
import { setPriceAlert } from './api.ts'
import { PRICE_ALERT_WORDS } from './locale/index.ts'
import styles from './PriceAlerts.module.css'

/**
 * **«هشدار قیمت» — set one** (5L-D part B, owner's brief 2026-10-14): a symbol of the account's own, the level at that
 * symbol's own decimals, which way the price must come, an optional note of at most 60 characters, and «چندروزه».
 *
 * - **From a #plan or an #analysis it is linked to that card** (`cardId`), and opens on the card's symbol.
 * - **The level is checked as he types**, at the instrument's scale and with no float (`decimalProblem`) — the same
 *   rule the server applies when it is sent. The server also reads the price now and refuses a level already passed;
 *   that refusal is said under the box, and what he typed stays (UX rule 4).
 * - A modal with boxes (D-574): no click beside it closes it, and `Esc` or × asks first once a box holds anything. `Ctrl+Enter` sets it.
 */
export function PriceAlertDialog({ accountId, instruments, symbol, cardId, onClose, onSet }: {
  accountId: string
  instruments: readonly Instrument[]
  /** The symbol it opens on — a card's own, or the account's first. */
  symbol: string | null
  cardId: string | null
  onClose: () => void
  onSet: () => void
}) {
  const words = useWords(PRICE_ALERT_WORDS)
  const common = useWords(COMMON_WORDS)
  const errorText = useErrorText()
  const [form, setForm] = useState({ symbol: symbol ?? instruments[0]?.symbol ?? '', price: '', direction: 'up' as PriceAlertDirection, note: '', multiDay: false })
  const [state, setState] = useState<{ busy: boolean; error: string | null; refused: PriceAlertRefusal | null; shown: boolean }>({ busy: false, error: null, refused: null, shown: false })
  const instrument = definitionFor(instruments, form.symbol) ?? undefined
  const priceWrong = instrument === undefined || form.price.trim() === '' || decimalProblem(form.price, instrument.price_scale) !== null

  const change = (next: Partial<typeof form>): void => {
    setForm({ ...form, ...next })
    setState({ busy: false, error: null, refused: null, shown: state.shown })
  }

  async function save(): Promise<void> {
    if (state.busy) return
    if (priceWrong) return void setState({ ...state, shown: true })
    setState({ busy: true, error: null, refused: null, shown: true })
    try {
      const outcome = await setPriceAlert(accountId, { symbol: form.symbol, price: form.price.trim(), direction: form.direction, note: form.note.trim(), card_id: cardId, multi_day: form.multiDay })
      if (outcome.state === 'set') return void onSet()
      setState({ busy: false, error: null, refused: outcome.reason, shown: true })
    } catch (cause: unknown) {
      setState({ busy: false, error: errorText(cause, words.saveError), refused: null, shown: true })
    }
  }

  const submit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault()
    void save()
  }
  const priceError = state.refused !== null && state.refused !== 'no-clock' && state.refused !== 'unknown-symbol' && state.refused !== 'not-armable'
    ? words.refused[state.refused] : state.shown && priceWrong ? words.priceError : undefined

  return (
    <Dialog
      open
      title={words.title}
      onClose={onClose}
      // A typed level or note is his; Esc and × ask before dropping it (D-574).
      dirty={() => form.price !== '' || form.note !== ''}
      onKeyDown={(event) => { if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) void save() }}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{common.cancel}</Button>
          <Button variant="primary" disabled={state.busy} data-price-alert-save onClick={() => { void save() }}>{state.busy ? words.saving : words.save}</Button>
        </>
      }
    >
      <form className={styles.form} onSubmit={submit} noValidate data-price-alert-form>
        {cardId !== null && <p className={styles.intro}>{words.fromCard}</p>}
        <div className={styles.pair}>
          <Field label={words.symbol} {...(state.refused === 'unknown-symbol' ? { error: words.refused['unknown-symbol'] } : {})}>
            {({ id, describedBy, invalid }) => (
              <Select id={id} aria-describedby={describedBy} invalid={invalid} value={form.symbol} data-price-alert-field="symbol" onChange={(event) => { change({ symbol: event.target.value }) }}>
                {instruments.map((one) => <option key={one.symbol} value={one.symbol}>{one.symbol}</option>)}
              </Select>
            )}
          </Field>
          <Field label={words.price} {...(instrument === undefined ? {} : { hint: words.priceHint(String(decimalsFor(instrument.price_scale))) })} {...(priceError === undefined ? {} : { error: priceError })}>
            {({ id, describedBy, invalid }) => (
              <TextInput id={id} aria-describedby={describedBy} invalid={invalid} dir="ltr" inputMode="decimal" autoFocus value={form.price} data-price-alert-field="price" onChange={(event) => { change({ price: event.target.value }) }} />
            )}
          </Field>
        </div>
        <fieldset className={styles.directions}>
          <legend className={styles.legend}>{words.direction}</legend>
          {PRICE_ALERT_DIRECTIONS.map((direction) => (
            <label key={direction} className={styles.tick} title={words.rule[direction]}>
              <input type="radio" name="price-alert-direction" value={direction} checked={form.direction === direction} data-price-alert-direction={direction} onChange={() => { change({ direction }) }} />
              <span>{words[direction]}</span>
            </label>
          ))}
        </fieldset>
        <Field label={words.note} hint={words.noteHint}>
          {({ id, describedBy }) => (
            <TextInput id={id} aria-describedby={describedBy} maxLength={PRICE_ALERT_NOTE_MAX} value={form.note} data-price-alert-field="note" onChange={(event) => { change({ note: event.target.value }) }} />
          )}
        </Field>
        <label className={styles.tick}>
          <input type="checkbox" checked={form.multiDay} data-price-alert-field="multi-day" onChange={(event) => { change({ multiDay: event.target.checked }) }} />
          <span>{words.multiDay}</span>
          <span className={styles.hint}>{words.multiDayHint}</span>
        </label>
        {state.refused === 'no-clock' && <p className={styles.error} role="alert">{words.refused['no-clock']}</p>}
        {state.error !== null && <p className={styles.error} role="alert">{state.error}</p>}
      </form>
    </Dialog>
  )
}

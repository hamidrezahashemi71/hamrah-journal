import { useState, type ReactNode } from 'react'

import type { SizingStatus } from '../../../shared/live-guard/sizing-status.ts'
import type { BudgetStatus } from '../../../shared/live-guard/status.ts'
import { formatMinor } from '../../../shared/money.ts'
import { formatScaled, parseDecimalToScaled } from '../../../shared/price.ts'
import type { Instrument } from '../../../shared/schemas/instrument.ts'
import { ticketNumber } from '../../../shared/schemas/primitives.ts'
import { hasOwnExitPlan, SETUPS } from '../../../shared/setups/index.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Field, Select, TextInput } from '../../design/index.ts'
import { REVIEW_WORDS } from '../cards/kinds/trade/review/locale/index.ts'
import { setupName } from '../cards/kinds/trade/review/setupName.ts'
import { formatLots } from '../cards/risk/format.ts'
import { RISK_WORDS } from '../cards/risk/locale/index.ts'
import { SIZING_WORDS } from './locale/index.ts'
import { sizingAnswer } from './sizingAnswer.ts'
import styles from './SizingPanel.module.css'

/**
 * **The sizing panel: what the next entry may risk, before he makes it** (5L-B2; Addendum B §6). A fold under the
 * guard's strip, on today's page, while the guard is watching this account.
 *
 * **It writes nothing.** No request, no draft, no storage: what he types lives in this component and is gone when the
 * page is — the assistant never trades, and an alert, not this panel, records what he then did
 * (`read-only.test.ts` holds the folder to that). The entry is typed, like the stop and the target: the journal reads
 * no live price. The target is his, from the chart; none is ever worked out from the stop.
 *
 * Every figure is `sizingAnswer`'s, from the guard's last status — the same formulas R11 judges by. It needs no
 * recorder: an account judged from the connector alone is sized the same way.
 */
export function SizingPanel({ budget, sizing, instruments, currency }: {
  budget: BudgetStatus | null
  /** Null when today's deals were not read: then nothing is sized, and the panel says so. */
  sizing: SizingStatus | null
  instruments: readonly Instrument[]
  currency: string
}) {
  const words = useWords(SIZING_WORDS)
  const risk = useWords(RISK_WORDS)
  const [symbol, setSymbol] = useState<string>(instruments.length === 1 ? (instruments[0]?.symbol ?? '') : '')
  const [direction, setDirection] = useState<'LONG' | 'SHORT'>('LONG')
  const [texts, setTexts] = useState({ entry: '', stop: '', target: '' })
  // The setup he is about to take (session 6): the registry's list, in place of the SP2L tick. The panel's own, unstored.
  const review = useWords(REVIEW_WORDS)
  const [setup, setSetup] = useState('')
  const fixedExitPlan = hasOwnExitPlan(setup === '' ? null : setup)

  const instrument = instruments.find((row) => row.symbol === symbol) ?? null
  /** `null` for an empty box, `undefined` for one that does not read as a price of this symbol. */
  const priceOf = (text: string): number | null | undefined => {
    if (text.trim() === '' || instrument === null) return null
    try {
      return parseDecimalToScaled(text.trim(), instrument.price_scale, 'price')
    } catch {
      return undefined
    }
  }
  const [entry, stop, target] = [priceOf(texts.entry), priceOf(texts.stop), priceOf(texts.target)]
  const money = (minor: number): string => `${formatMinor(minor)} ${currency}`

  const priceBox = (name: keyof typeof texts, label: string, read: number | null | undefined) => (
    <Field label={label} {...(read === undefined ? { error: words.unreadable } : {})}>
      {({ id, describedBy, invalid }) => (
        <TextInput
          id={id} aria-describedby={describedBy} invalid={invalid} inputMode="decimal" dir="ltr" value={texts[name]} data-sizing-input={name}
          onChange={(event) => { setTexts({ ...texts, [name]: event.target.value }) }}
        />
      )}
    </Field>
  )

  return (
    <details className={styles.panel} data-sizing>
      <summary className={styles.title}>{words.title}</summary>
      <p className={styles.note}>{words.note}</p>
      <div className={styles.inputs}>
        <Field label={risk.fields.symbol}>
          {({ id, describedBy, invalid }) => (
            <Select id={id} aria-describedby={describedBy} invalid={invalid} value={symbol} data-sizing-input="symbol" onChange={(event) => { setSymbol(event.target.value) }}>
              {instruments.length !== 1 && <option value="">—</option>}
              {instruments.map((row) => <option key={row.symbol} value={row.symbol}>{row.symbol}</option>)}
            </Select>
          )}
        </Field>
        <Field label={risk.fields.direction}>
          {({ id, describedBy, invalid }) => (
            <Select id={id} aria-describedby={describedBy} invalid={invalid} value={direction} data-sizing-input="direction" onChange={(event) => { setDirection(event.target.value === 'SHORT' ? 'SHORT' : 'LONG') }}>
              <option value="LONG">{risk.fields.long}</option>
              <option value="SHORT">{risk.fields.short}</option>
            </Select>
          )}
        </Field>
        {priceBox('entry', risk.position.entry, entry)}
        {priceBox('stop', risk.position.stop, stop)}
        {priceBox('target', risk.position.target, target)}
      </div>
      <Field label={review.setup.label}>
        {({ id, describedBy, invalid }) => (
          <Select id={id} aria-describedby={describedBy} invalid={invalid} value={setup} data-sizing-input="setup" onChange={(event) => { setSetup(event.target.value) }}>
            <option value="">—</option>
            {SETUPS.map((one) => <option key={one.id} value={one.id}>{setupName(one.id, review)}</option>)}
          </Select>
        )}
      </Field>

      {sizing === null ? (
        <p className={styles.blocked} role="status" data-sizing-blocked="not-read">{words.notRead}</p>
      ) : symbol === '' ? null : (
        <Answer
          answer={sizingAnswer({ budget, sizing, symbol, direction, instrument, entryScaled: entry ?? null, stopScaled: stop ?? null, targetScaled: target ?? null, fixedExitPlan })}
          sizing={sizing} priced={instrument !== null} money={money}
        />
      )}
      {budget?.lock?.state === 'active' && sizing !== null && <LockStops stops={sizing.lock_stops} />}
    </details>
  )
}

function Answer({ answer, sizing, priced, money }: {
  answer: ReturnType<typeof sizingAnswer>
  sizing: SizingStatus
  priced: boolean
  money: (minor: number) => string
}) {
  const words = useWords(SIZING_WORDS)
  const { size } = answer
  const ratio = (hundredths: number): string => formatScaled(hundredths, 100)
  const minimum = sizing.rr_min_hundredths === null ? '' : ratio(sizing.rr_min_hundredths)
  const facts: { key: string; text: ReactNode }[] = [
    ...(answer.leg === null ? [] : [{ key: 'leg', text: words.leg(String(answer.leg)) }]),
    ...(answer.allowed_minor === null ? [] : [{ key: 'allowed', text: words.allowed(money(answer.allowed_minor)) }]),
    ...(size.state === 'sized' ? [{ key: 'lots', text: words.lots(formatLots(size.volume_lots_hundredths), money(size.risk_minor)) }] : []),
    ...(answer.q_hundredths === null ? [] : [{ key: 'q', text: words.q(ratio(answer.q_hundredths)) }]),
    ...(answer.rr_hundredths === null ? [] : [{ key: 'rr', text: words.rr(ratio(answer.rr_hundredths)) }]),
  ]
  const blocked = answer.blocked.map((reason) => ({ reason, text: reason === 'max-adds' ? words.maxAdds(String(sizing.max_adds ?? '')) : words.blocked[reason] }))
  const sizeNote = !priced ? words.noInstrument : size.state === 'stop-side' ? words.stopSide : size.state === 'too-small' ? words.tooSmall
    : size.state === 'waiting' && blocked.length === 0 ? words.waiting : null

  return (
    <>
      {facts.length > 0 && (
        <p className={styles.answer} data-sizing-answer>
          {facts.map((fact, index) => <span key={fact.key} data-sizing-fact={fact.key}>{index > 0 ? ' · ' : ''}{fact.text}</span>)}
        </p>
      )}
      {/* A first leg under his minimum R:R: a flag — or, for a setup with its own exit plan, the same fact as plain information. */}
      {answer.rr === 'below' && <p className={styles.blocked} role="status" data-sizing-rr="below">{words.rrBelow(minimum)}</p>}
      {answer.rr === 'below-fixed-plan' && <p className={styles.note} data-sizing-rr="below-fixed-plan">{words.rrBelowFixedPlan(minimum)}</p>}
      {blocked.map(({ reason, text }) => <p key={reason} className={styles.blocked} role="status" data-sizing-blocked={reason}>{text}</p>)}
      {sizeNote !== null && <p className={styles.note} role="status" data-sizing-size={priced ? size.state : 'no-instrument'}>{sizeNote}</p>}
      {size.state === 'sized' && !size.cost_known && <p className={styles.note} role="status" data-sizing-cost="unknown">{words.costUnknown}</p>}
    </>
  )
}

/** While the profit lock holds: the stop, per open position, that would secure the lock's level (Addendum §6). */
function LockStops({ stops }: { stops: SizingStatus['lock_stops'] }) {
  const words = useWords(SIZING_WORDS)
  if (stops === null) return <p className={styles.note} data-sizing-lock-stops="unknown">{words.securingUnknown}</p>
  if (stops.length === 0) return null
  return (
    <div data-sizing-lock-stops>
      <p className={styles.note}>{words.securing}</p>
      <ul className={styles.stops}>
        {stops.map((stop) => (
          <li key={stop.ticket} data-sizing-lock-stop={stop.ticket}>{words.securingStop(stop.symbol, ticketNumber(stop.ticket), formatScaled(stop.stop_scaled, stop.price_scale))}</li>
        ))}
      </ul>
    </div>
  )
}

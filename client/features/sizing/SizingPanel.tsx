import { useState, type ReactNode } from 'react'

import { definitionFor } from '../../../shared/instrument-definition.ts'
import type { PropFigures } from '../../../shared/live-guard/prop.ts'
import type { PropDrawdown } from '../../../shared/live-guard/prop-drawdown.ts'
import type { SizingStatus } from '../../../shared/live-guard/sizing-status.ts'
import type { BudgetStatus } from '../../../shared/live-guard/status.ts'
import { formatMinor } from '../../../shared/money.ts'
import { formatScaled, parseDecimalToScaled } from '../../../shared/price.ts'
import { riskPctBpOf } from '../../../shared/risk.ts'
import type { Instrument } from '../../../shared/schemas/instrument.ts'
import { hasOwnExitPlan, pickableSetups } from '../../../shared/setups/index.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Field, Select, TextInput } from '../../design/index.ts'
import { REVIEW_WORDS } from '../cards/kinds/trade/review/locale/index.ts'
import { setupName } from '../cards/kinds/trade/review/setupName.ts'
import { useSettingsLists } from '../settings/lists.ts'
import { formatLots } from '../cards/risk/format.ts'
import { WeightBreakdown } from '../day-context/WeightBreakdown.tsx'
import { weightFor, type WeightInputs } from '../day-context/weightInputs.ts'
import { RISK_WORDS } from '../cards/risk/locale/index.ts'
import { SIZING_WORDS } from './locale/index.ts'
import type { EntryType } from '../../../shared/schemas/entry-type.ts'
import { EntryTypeChips } from '../entry-type/EntryTypeChips.tsx'
import { ceilingCapLines } from './ceilingCapText.ts'
import { entryGate, type GateRow } from './gates.ts'
import { LockStops } from './LockStops.tsx'
import { openRiskCapText } from './openRiskCap.ts'
import { sizingAnswer } from './sizingAnswer.ts'
import { GateLine } from './GateLine.tsx'
import styles from './SizingPanel.module.css'

/** The price the "enter a price like …" example is written at, in the symbol's own decimals: 4150.00, or 4150.000. */
const EXAMPLE_PRICE = 4150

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
 *
 * **Sized with the watched account's own definition** (INSTR-1, 0027), and one line says which: two brokers quote one
 * symbol at two scales, so a size is only as right as the definition it came from. An account that defines nothing
 * yet is told where to define a symbol, in place of boxes that could price nothing.
 */
export function SizingPanel({ budget, sizing, prop, propDrawdown = null, instruments, accountName, currency, weights, balanceAtDayStartMinor, gates, firstTouchWarning }: {
  budget: BudgetStatus | null
  /** Today's gate rows above the answer — Q1 (GREEN-2, D-665), the day ended, the missed-setup urge (GREEN-3). Each warns: the size is still given. */
  gates: readonly GateRow[]
  /** His words for a FIRST_TOUCH entry (GREEN-3 A), from his day rules; null while they are not read. */
  firstTouchWarning: string | null
  /** The prop firm's limits as the guard last measured them: the open-risk limit caps the lots (PROP-1, D-649). */
  prop: PropFigures | null
  /** The firm's two ceilings as the guard last measured them: they cap the lots too (PROP-2, D-678). */
  propDrawdown?: PropDrawdown | null
  /** What w is read from (CTX-1), gathered by the strip — this folder fetches nothing. */
  weights: WeightInputs
  /** What «ریسک پایه» is a percentage of: the guard's balance at the broker day's start. */
  balanceAtDayStartMinor: number | null
  /** Null when today's deals were not read: then nothing is sized, and the panel says so. */
  sizing: SizingStatus | null
  /** This account's definitions — never another's (`definitionFor` refuses a list that spans two). */
  instruments: readonly Instrument[]
  accountName: string
  currency: string
}) {
  const words = useWords(SIZING_WORDS)
  const risk = useWords(RISK_WORDS)
  // What he picked — and, until he picks, the account's one definition when it has exactly one. Derived on every
  // render, never seeded into the state: the definitions may arrive after the panel is drawn, and a select showing
  // its only option over a state still blank sized nothing while looking chosen (found by `sizing-panel.spec.ts`, SET-1).
  const [picked, setSymbol] = useState('')
  const symbol = picked !== '' ? picked : instruments.length === 1 ? (instruments[0]?.symbol ?? '') : ''
  const [direction, setDirection] = useState<'LONG' | 'SHORT'>('LONG')
  const [texts, setTexts] = useState({ entry: '', stop: '', target: '' })
  // The setup he is about to take (session 6): the Settings page's list (SET-1) — the ones he still trades — in place
  // of the SP2L tick. Read from context, never fetched here (`read-only.test.ts`). The panel's own, unstored.
  const { setups } = useSettingsLists()
  const review = useWords(REVIEW_WORDS)
  const [setup, setSetup] = useState('')
  // How he means to get in (GREEN-3 A): the panel's own, unstored, like the setup — it asks the FIRST_TOUCH row.
  const [entryType, setEntryType] = useState<EntryType | null>(null)
  const fixedExitPlan = hasOwnExitPlan(setups, setup === '' ? null : setup)
  const setupRrMinHundredths = setups.find((one) => one.id === setup)?.rr_min_hundredths ?? null
  // w_ctx × w_news — 15c's halving is already in the per-trade limit, so it is shown and not applied (owner's ruling).
  const weight = symbol === '' ? null : weightFor(weights, { direction, symbol, drawdown: 'in-limit' })

  const instrument = definitionFor(instruments, symbol)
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
    <Field label={label} {...(read === undefined && instrument !== null ? { error: words.unreadable(formatScaled(EXAMPLE_PRICE * instrument.price_scale, instrument.price_scale)) } : {})}>
      {({ id, describedBy, invalid }) => (
        <TextInput
          id={id} aria-describedby={describedBy} invalid={invalid} inputMode="decimal" dir="ltr" value={texts[name]} data-sizing-input={name}
          onChange={(event) => { setTexts({ ...texts, [name]: event.target.value }) }}
        />
      )}
    </Field>
  )

  if (instruments.length === 0) {
    return (
      <details className={styles.panel} data-sizing>
        <summary className={styles.title}>{words.title}</summary>
        <p className={styles.note} role="status" data-sizing-empty>{words.noInstruments}</p>
      </details>
    )
  }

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
      {instrument !== null && <Source instrument={instrument} accountName={accountName} money={money} />}
      <Field label={review.setup.label}>
        {({ id, describedBy, invalid }) => (
          <Select id={id} aria-describedby={describedBy} invalid={invalid} value={setup} data-sizing-input="setup" onChange={(event) => { setSetup(event.target.value) }}>
            <option value="">—</option>
            {pickableSetups(setups, null).map((one) => <option key={one.id} value={one.id}>{setupName(one.id, review, setups)}</option>)}
          </Select>
        )}
      </Field>

      <EntryTypeChips value={entryType} onChange={setEntryType} />
      {[...gates, ...entryGate(entryType, firstTouchWarning, words.gates)].map((row) => <GateLine key={row.key} mark={row.mark} gate={{ attribute: 'data-sizing-gate', value: row.key }}>{row.text}</GateLine>)}
      {sizing === null ? (
        <p className={styles.blocked} role="status" data-sizing-blocked="not-read">{words.notRead}</p>
      ) : symbol === '' ? null : (
        <Answer
          answer={sizingAnswer({ budget, sizing, symbol, direction, instrument, entryScaled: entry ?? null, stopScaled: stop ?? null, targetScaled: target ?? null, fixedExitPlan, setupRrMinHundredths, weightBp: weight?.applied_bp ?? null, prop, propDrawdown })}
          sizing={sizing} priced={instrument !== null} maxLot={instrument?.max_lot ?? null} money={money}
          breakdown={(allowed) => <WeightBreakdown weight={weight} inputs={weights} baseRiskBp={allowed === null || balanceAtDayStartMinor === null ? null : riskPctBpOf(allowed, balanceAtDayStartMinor)} />}
        />
      )}
      {budget?.lock?.state === 'active' && sizing !== null && <LockStops stops={sizing.lock_stops} />}
    </details>
  )
}

/**
 * **Which definition sized it** — one line, under the boxes: whose it is, the broker's server it was read from (or
 * that it was carried over from before definitions were per account, 0027), and the four figures the size depends on.
 */
function Source({ instrument, accountName, money }: { instrument: Instrument; accountName: string; money: (minor: number) => string }) {
  const { source } = useWords(SIZING_WORDS)
  const facts: { key: string; text: ReactNode }[] = [
    { key: 'account', text: source.account(accountName) },
    { key: 'server', text: instrument.spec_server === null ? source.carriedOver : <bdi dir="ltr">{instrument.spec_server}</bdi> },
    { key: 'contract', text: source.contract(money(instrument.value_per_unit_minor)) },
    { key: 'step', text: source.step(formatLots(instrument.lot_step)) },
    { key: 'min', text: source.min(formatLots(instrument.min_lot)) },
    ...(instrument.max_lot === null ? [] : [{ key: 'max', text: source.max(formatLots(instrument.max_lot)) }]),
  ]
  return (
    <p className={styles.note} data-sizing-source={instrument.symbol}>
      {facts.map((fact, index) => <span key={fact.key} data-sizing-source-fact={fact.key}>{index > 0 ? ' · ' : ''}{fact.text}</span>)}
    </p>
  )
}

function Answer({ answer, sizing, priced, maxLot, money, breakdown }: {
  answer: ReturnType<typeof sizingAnswer>
  /** The weight's terms, under the lots — given the allowed risk they weigh. */
  breakdown: (allowedMinor: number | null) => ReactNode
  sizing: SizingStatus
  priced: boolean
  /** The broker's largest order, in hundredths of a lot — null when the definition holds none. Said, never enforced. */
  maxLot: number | null
  money: (minor: number) => string
}) {
  const words = useWords(SIZING_WORDS)
  const { size } = answer
  const ratio = (hundredths: number): string => formatScaled(hundredths, 100)
  const minimum = answer.rr_min === null ? '' : ratio(answer.rr_min.hundredths)
  const facts: { key: string; text: ReactNode }[] = [
    ...(answer.leg === null ? [] : [{ key: 'leg', text: words.leg(String(answer.leg)) }]),
    ...(answer.allowed_minor === null ? [] : [{ key: 'allowed', text: words.allowed(money(answer.allowed_minor)) }]),
    // PROP-1 (D-649): the room under the prop firm's open-risk limit, beside the allowed risk it may cap.
    ...(answer.open_risk_cap === null ? [] : [{ key: 'open-risk-cap', text: openRiskCapText(answer.open_risk_cap, words, money) }]),
    // PROP-2 (D-678): the cap that binds among the three, named — and a ceiling whose room is not known.
    ...ceilingCapLines(answer.ceiling_cap, words, money),
    ...(size.state === 'sized' ? [{ key: 'lots', text: words.lots(formatLots(size.volume_lots_hundredths), money(size.risk_minor)) }] : []),
    ...(answer.q_hundredths === null ? [] : [{ key: 'q', text: words.q(ratio(answer.q_hundredths)) }]),
    ...(answer.rr_hundredths === null ? [] : [{ key: 'rr', text: words.rr(ratio(answer.rr_hundredths)) }]),
    // The least R:R beside it, and whose: the setup version's own, else the account's (CTX-1). Advisory, never a block.
    ...(answer.rr_hundredths === null || answer.rr_min === null ? [] : [{ key: 'rr-min', text: words.rrMin(minimum, answer.rr_min.source) }]),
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
      {breakdown(answer.allowed_minor)}
      {answer.rr === 'below' && <p className={styles.blocked} role="status" data-sizing-rr="below">{words.rrBelow(minimum)}</p>}
      {answer.rr === 'below-fixed-plan' && <p className={styles.note} data-sizing-rr="below-fixed-plan">{words.rrBelowFixedPlan(minimum)}</p>}
      {blocked.map(({ reason, text }) => <p key={reason} className={styles.blocked} role="status" data-sizing-blocked={reason}>{text}</p>)}
      {sizeNote !== null && <p className={styles.note} role="status" data-sizing-size={priced ? size.state : 'no-instrument'}>{sizeNote}</p>}
      {size.state === 'sized' && maxLot !== null && size.volume_lots_hundredths > maxLot && (
        <p className={styles.note} role="status" data-sizing-max="above">{words.aboveMax(formatLots(size.volume_lots_hundredths), formatLots(maxLot))}</p>
      )}
      {size.state === 'sized' && !size.cost_known && <p className={styles.note} role="status" data-sizing-cost="unknown">{words.costUnknown}</p>}
    </>
  )
}

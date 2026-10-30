import { useState, type ReactNode } from 'react'

import { LEAST_PROVING_PROFIT_MINOR, type DefinitionRefusal } from '../../../shared/instrument-definition.ts'
import { formatMinor } from '../../../shared/money.ts'
import type { Instrument } from '../../../shared/schemas/instrument.ts'
import { ticketNumber } from '../../../shared/schemas/primitives.ts'
import { useErrorText, useWords } from '../../app/locale/useWords.ts'
import type { Words } from '../../app/locale/words.ts'
import { useResource } from '../../app/useResource.ts'
import { Button, useToast } from '../../design/index.ts'
import { COMMON_WORDS } from '../../design/locale/index.ts'
import { formatLots } from '../cards/risk/format.ts'
import { defineInstrument, readDefinition, type DefinitionAnswer } from './definitionApi.ts'
import { definitionView, type DefinitionFacts } from './definitionView.ts'
import type en from './locale/en.ts'
import { TERMINAL_WORDS } from './locale/index.ts'
import styles from './DefineInstrument.module.css'

/**
 * **"Define XAUUSD for this account from MetaTrader?" — asked once, with the figures on screen** (INSTR-1, 0027).
 *
 * A definition is one account's: FeneFX quotes gold to three decimals where Alpari quotes two, and a card stores no
 * scale, so the row that says what its integers mean is read from the account's own terminal and never rewritten.
 * That is why this is a question and not a silent write — the answer prices every card the account will ever write
 * on the symbol — and why it shows everything it would store before the one button that stores it.
 *
 * It reads when it is shown and when he asks again; never on a timer. **The server decides** — it re-reads the
 * terminal on the confirm, and a refusal comes back as its own new answer, which replaces the preview here. Used by
 * the day sync (under a deal of a symbol the account does not define) and by `#/terminal` (before the first trade).
 * A confirm that fails is a toast (D-818); the offer stays, to be confirmed again.
 */
interface DefineInstrumentProps {
  symbol: string
  /** The row was written: whatever lists the account's definitions re-reads them. */
  onDefined: (instrument: Instrument) => void
  /** Declining writes nothing. */
  onCancel: () => void
}

export function DefineInstrument({ symbol, onDefined, onCancel }: DefineInstrumentProps) {
  const words = useWords(TERMINAL_WORDS)
  const common = useWords(COMMON_WORDS)
  const errorText = useErrorText()
  const read = useResource((signal) => readDefinition(symbol, signal), [symbol])
  /** A refused confirm's answer — the server's judgement at the moment of the write — shown in place of the preview. */
  const [refused, setRefused] = useState<DefinitionAnswer | null>(null)
  const [saving, setSaving] = useState(false)
  const say = useToast()
  const failed = (text: string): void => { say({ key: `define-${symbol}`, tone: 'error', text }) }
  const { define, spec } = words

  async function confirm(): Promise<void> {
    setSaving(true)
    try {
      const result = await defineInstrument(symbol)
      if (result.state === 'defined') onDefined(result.instrument)
      else if (result.state === 'refused') setRefused(result.answer)
      else failed(result.error)
    } catch (cause: unknown) {
      failed(errorText(cause, define.failed))
    } finally {
      setSaving(false)
    }
  }

  const answer = refused ?? read.data
  if (read.error !== null && refused === null) {
    return (
      <p className={styles.error} role="alert">
        {read.error} <Button variant="ghost" size="sm" onClick={read.reload}>{common.tryAgain}</Button>
      </p>
    )
  }
  if (answer === null || (read.loading && refused === null)) return <p className={styles.muted} role="status">{define.reading}</p>

  const view = definitionView(answer)
  const dismiss = <Button variant="secondary" size="sm" onClick={onCancel}>{common.close}</Button>
  switch (view.state) {
    case 'terminal':
      return (
        <div className={styles.define} data-define={symbol} data-define-state={view.reading.state}>
          {view.reading.state === 'absent' ? (
            <p className={styles.muted} role="status">{spec.absent[view.reading.reason]}</p>
          ) : (
            <p className={styles.error} role="alert">
              {view.reading.state === 'refused' ? spec.refused : spec.unreadable} <bdi dir="ltr" className={styles.detail}>{view.reading.detail}</bdi>
            </p>
          )}
          <div className={styles.actions}>{dismiss}</div>
        </div>
      )
    case 'unlinked':
      return (
        <div className={styles.define} data-define={symbol} data-define-state="unlinked">
          <p className={styles.error} role="alert">{define.unlinked(String(view.login))}</p>
          <div className={styles.actions}>{dismiss}</div>
        </div>
      )
    case 'standing':
      return (
        <div className={styles.define} data-define={symbol} data-define-state="standing">
          <p className={styles.muted} role="status">{define.standing(symbol, view.account)}</p>
          <div className={styles.actions}>{dismiss}</div>
        </div>
      )
    case 'refused': {
      const money = (minor: number): string => `${formatMinor(minor)} ${view.currency}`
      return (
        <div className={styles.define} data-define={symbol} data-define-state="refused">
          {view.refusals.map((refusal) => (
            <p key={refusal.reason} className={styles.error} role="alert" data-define-refusal={refusal.reason}>{refusalText(refusal, words, money)}</p>
          ))}
          <div className={styles.actions}>{dismiss}</div>
        </div>
      )
    }
    case 'offer':
      return (
        <div className={styles.define} data-define={symbol} data-define-state="offer">
          <p className={styles.question}>{define.question(symbol, view.facts.account)}</p>
          <Facts facts={view.facts} />
          <div className={styles.actions}>
            <Button variant="primary" size="sm" disabled={saving} onClick={() => void confirm()}>{define.confirm}</Button>
            <Button variant="secondary" size="sm" disabled={saving} onClick={onCancel}>{define.cancel}</Button>
          </div>
        </div>
      )
  }
}

/** Everything the row would hold, as label and figure — the figures isolated left to right, in Latin digits. */
function Facts({ facts }: { facts: DefinitionFacts }) {
  const { define, spec } = useWords(TERMINAL_WORDS)
  const money = (minor: number): string => `${formatMinor(minor)} ${facts.currency}`
  const { derivations } = facts
  const rows: { key: string; label: string; value: ReactNode }[] = [
    { key: 'price_scale', label: spec.fields.price_scale, value: define.scale(String(facts.decimals), String(facts.priceScale)) },
    { key: 'value', label: spec.fields.value_per_unit_minor, value: <><bdi dir="ltr">{money(facts.valueMinor)}</bdi>{derivations === null && <>{' — '}{define.agree}</>}</> },
    ...(derivations === null ? [] : [
      { key: 'from_tick', label: define.fromTick, value: <bdi dir="ltr">{money(derivations.fromTickMinor)}</bdi> },
      { key: 'from_contract', label: define.fromContract, value: <bdi dir="ltr">{money(derivations.fromContractMinor)}</bdi> },
    ]),
    { key: 'lot_step', label: spec.fields.lot_step, value: <bdi dir="ltr">{formatLots(facts.lotStep)}</bdi> },
    { key: 'min_lot', label: spec.fields.min_lot, value: <bdi dir="ltr">{formatLots(facts.minLot)}</bdi> },
    { key: 'max_lot', label: define.maxLot, value: <bdi dir="ltr">{formatLots(facts.maxLot)}</bdi> },
    { key: 'broker', label: define.broker, value: define.brokerAccount(facts.server, String(facts.login)) },
  ]
  return (
    <>
      <dl className={styles.facts}>
        {rows.map((row) => (
          <div key={row.key} className={styles.fact} data-define-fact={row.key}>
            <dt>{row.label}</dt>
            <dd>{row.value}</dd>
          </div>
        ))}
      </dl>
      {derivations !== null && (
        <p className={styles.muted} data-define-proved={derivations.picked}>
          {(derivations.picked === 'tick-value' ? define.provedByTick : define.provedByContract)(ticketNumber(derivations.ticket), money(facts.valueMinor))}
        </p>
      )}
    </>
  )
}

/** A refusal names the two numbers that disagree (§22's rule). Over this feature's own union, not a card kind. */
function refusalText(refusal: DefinitionRefusal, words: Words<typeof en>, money: (minor: number) => string): ReactNode {
  const { define, spec } = words
  switch (refusal.reason) {
    case 'profit-currency':
      return spec.refusal.profitCurrency(refusal.currencyProfit, refusal.accountCurrency)
    case 'asymmetric-tick-value':
      return spec.refusal.asymmetricTickValue
    case 'volume-bounds':
      return define.refusal.volumeBounds(formatLots(refusal.minLot), formatLots(refusal.maxLot))
    case 'needs-a-closed-deal':
      return define.refusal.needsClosedDeal(money(refusal.fromTickValue), money(refusal.fromContractSize), money(LEAST_PROVING_PROFIT_MINOR))
    case 'deals-prove-nothing':
      return define.refusal.dealsProveNothing(money(refusal.fromTickValue), money(refusal.fromContractSize), String(refusal.deals))
  }
}

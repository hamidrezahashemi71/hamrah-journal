import { useState, type ReactNode } from 'react'

import type { Instrument } from '../../../../shared/schemas/instrument.ts'
import type { Card } from '../../../../shared/schemas/card.ts'
import type { CardPayload } from '../kinds/types.ts'
import {
  DirectionField,
  NoInstruments,
  PriceField,
  RiskGroup,
  RiskRow,
  SymbolField,
} from './RiskFields.tsx'
import { explainPrice, explainScaled, HUNDREDTHS_SCALE } from './format.ts'
import { useRiskDraft, type RiskForm, type RiskTexts } from './useRiskDraft.ts'
import type { Direction } from './types.ts'

/**
 * The half of a position form that is **identical on `#plan` and `#trade`** — the instrument, the
 * direction, and the three prices.
 *
 * Part 2 §10 gives the two kinds the same columns, intended on one and actual on the other, and
 * these five boxes mean the same thing on both: this instrument, this way round, in at this price,
 * out at these two. There is nothing for a parent to vary about them.
 *
 * **What is deliberately NOT here is the size row**, because that is the one thing the two cards
 * disagree about (Part 5):
 *
 * - `PlanForm` renders a risk-percent box and a volume seeded from it — *give it a percentage, get
 *   a size.*
 * - `TradeForm` renders a volume box and reads the risk off the strip — *give it the size you
 *   really sent, get the risk you really ran.*
 *
 * §21 requires that difference to be expressed by **which fields each parent renders**, never by a
 * flag inside a shared one. So this file has no `mode`, no `isPlan` and no `readOnlyFields`, and
 * the seam is checkable by reading its props: everything it takes describes a position, and
 * nothing describes a caller.
 */

export interface PositionForm extends RiskForm {
  readonly symbol: string | null
  readonly setSymbol: (symbol: string | null) => void
  /** The resolved row, or null when no symbol is chosen or the table is empty. */
  readonly instrument: Instrument | null
  readonly instruments: readonly Instrument[]
  /**
   * **Whether this card has a position on it at all**, which is a question about what the human
   * did rather than about which boxes ended up full. See `positionPayload` for the SEVERE that
   * made the difference matter.
   *
   * True when he has touched any position control this session, or when the card already had one.
   */
  readonly hasPosition: boolean
  /**
   * Whether the balance the risk percentage is measured against is known.
   *
   * False only while the month view has not loaded or failed to. The prices still work — they need
   * the instrument's scale, not the balance — but a percentage and a size derived from one cannot
   * be computed, and saying so is better than sizing against a zero that looks like a real
   * (and, for a prop account, possible) balance.
   */
  readonly balanceKnown: boolean
  /** The boxes as raw text, for the card draft (D-065). */
  readonly draftValues: Record<string, string>
  /** The same values as the form opened with, so "nothing was typed" stays distinguishable. */
  readonly baselineValues: Record<string, string>
  readonly restoreFromDraft: (values: Record<string, string>) => void
}

interface UsePositionFormOptions {
  readonly card: Card | undefined
  readonly instruments: readonly Instrument[]
  /**
   * The account's derived balance, for a new card — `null` when it is not known yet. An existing
   * card uses its own frozen figure instead (Part 3 §14).
   */
  readonly balanceMinor: number | null
}

export function usePositionForm({
  card,
  instruments,
  balanceMinor,
}: UsePositionFormOptions): PositionForm {
  /**
   * A new card opens on the first instrument, because there is one and picking it every time would
   * be a keystroke charged on every entry. An existing card keeps whatever it was saved with —
   * including null, which is a card that is only words.
   */
  const [symbol, setSymbolState] = useState<string | null>(
    () => (card === undefined ? (instruments[0]?.symbol ?? null) : card.symbol),
  )

  const instrument = instruments.find((row) => row.symbol === symbol) ?? null

  /**
   * **Set by every position control, and never inferred.**
   *
   * The alternative — working out afterwards whether a position exists by looking at which boxes
   * are full — is what dropped a chosen direction and a typed risk percentage on the floor. A
   * dropdown left at its default and a dropdown deliberately set to the same value are
   * indistinguishable in the value; they differ only in what happened, so what happened is what is
   * recorded. Form state, like `targetTouched`, and it dies with the form for the same reason.
   */
  const [touched, setTouched] = useState(false)
  const cameWithPosition = card !== undefined && cardHasPosition(card)

  /**
   * **The balance the percentage is measured against**, and the one place Part 3 §14's column earns
   * its existence: an existing card uses the balance frozen when it was saved, not today's. A plan
   * made at $10,000 risking 1% must not read 0.83% once the account reaches $12,000 — a figure that
   * was never true and that nobody chose.
   */
  const risk = useRiskDraft({
    instrument,
    balanceMinor: card?.balance_at_plan_minor ?? balanceMinor,
    card,
  })

  // Captured once. Recomputing it each render would make the draft's "has anything been typed?"
  // fingerprint chase the form's own state around (see `CardFormFrame`'s `initialTime`).
  const [baselineValues] = useState<Record<string, string>>(() => ({
    ...valuesOf(risk.texts, symbol, risk.draft.direction),
  }))

  return {
    ...risk,
    setText: (field, text) => {
      setTouched(true)
      risk.setText(field, text)
    },
    setDirection: (direction) => {
      setTouched(true)
      risk.setDirection(direction)
    },
    hasPosition: touched || cameWithPosition,
    balanceKnown: (card?.balance_at_plan_minor ?? balanceMinor) !== null,
    symbol,
    setSymbol: (next) => {
      setTouched(true)
      setSymbolState(next)
      /**
       * **Changing the instrument empties the prices, and that is correctness rather than
       * convenience.** `439412` is 4394.12 at gold's scale of 100 and 4.39412 at a five-decimal
       * pair's 100000 — the same integer, a different price. Carrying the digits across would
       * silently reinterpret every one of them.
       */
      if (next !== symbol) risk.reset()
    },
    instrument,
    instruments,
    draftValues: valuesOf(risk.texts, symbol, risk.draft.direction),
    baselineValues,
    restoreFromDraft: (values) => {
      /**
       * A restored draft counts as a touch **only if it actually carried a position** — compared
       * against the baseline, which is what the form opened with.
       *
       * Marking it unconditionally would be the dropped-direction bug wearing a third hat: a draft
       * of a words-only plan (he typed prose, reloaded, came back) would arrive claiming a position
       * and write a symbol and a direction he never chose.
       */
      if (Object.keys(baselineValues).some((key) => (values[key] ?? '') !== baselineValues[key])) {
        setTouched(true)
      }
      const restoredSymbol = values.symbol ?? ''
      setSymbolState(restoredSymbol === '' ? null : restoredSymbol)
      risk.restore(
        {
          entry: values.entry ?? '',
          stop: values.stop ?? '',
          target: values.target ?? '',
          volume: values.volume ?? '',
          riskPct: values.riskPct ?? '',
        },
        // Parsed rather than trusted: a draft is untrusted input like any other (`draft.ts`).
        values.direction === 'SHORT' ? 'SHORT' : 'LONG',
      )
    },
  }
}

/**
 * Whether a saved card already carries a position — so that editing only its prose does not strip
 * one it had.
 *
 * Every column is checked, not just the prices, for the same reason `hasPosition` is tracked rather
 * than inferred: a card saved with a direction and no prices is a card with a direction, and the
 * edit that fixes a typo in its note must not be what deletes it.
 */
function cardHasPosition(card: Card): boolean {
  return (
    card.symbol !== null ||
    card.direction !== null ||
    card.entry_price_scaled !== null ||
    card.stop_price_scaled !== null ||
    card.target_price_scaled !== null ||
    card.volume_lots_hundredths !== null ||
    card.risk_pct_bp !== null
  )
}

function valuesOf(texts: RiskTexts, symbol: string | null, direction: Direction): Record<string, string> {
  return {
    symbol: symbol ?? '',
    direction,
    entry: texts.entry,
    stop: texts.stop,
    target: texts.target,
    volume: texts.volume,
    riskPct: texts.riskPct,
  }
}

/**
 * The position columns this form is sending, or all-null when the card has no position on it.
 *
 * **A card with no position writes no position.** A plan that is still only words — *"waiting for
 * London"* — must not silently acquire a symbol and a direction it never had, because a month later
 * that reads as a position he planned. So the whole group travels together.
 *
 * ## What "has a position" means, and the SEVERE that got this wrong
 *
 * The first cut answered it from the draft: *are any of entry, stop, target or volume filled in?*
 * `data-integrity-reviewer` found the hole. **`direction` and `risk_pct_bp` are position columns a
 * person can set with no price typed at all** — the direction is a dropdown that is never
 * "unparseable", and the risk percentage is a box of its own on a plan. Flip the direction to
 * SHORT, or type `2.00` into Risk %, save with no prices yet, and both were nulled on the way out:
 * no error, no message, nothing on the card.
 *
 * That is D-097's defect one layer up, and it is the more insidious layer — D-097 at least had a
 * value the parser could object to. Here the values were perfectly valid and were dropped by a
 * question that never asked about them.
 *
 * So the question is now **"has he touched the position at all?"**, tracked as it happens
 * (`hasPosition` on the form) rather than reconstructed afterwards from what happens to be filled
 * in. It is the same shape as `targetTouched`, for the same reason: what the human did is a fact
 * about this editing session that cannot be inferred from the values left behind.
 *
 * `balance_at_plan_minor` is absent because it is the server's (D-087): written once, on create,
 * from the balance the server derives. A client-supplied one would be a number the app never
 * computed sitting in the denominator of every percentage that card ever shows.
 */
export function positionPayload(position: PositionForm): Partial<CardPayload> {
  const { draft, symbol } = position

  if (!position.hasPosition) {
    return {
      symbol: null,
      direction: null,
      entry_price_scaled: null,
      stop_price_scaled: null,
      target_price_scaled: null,
      volume_lots_hundredths: null,
      risk_input_mode: null,
      risk_pct_bp: null,
    }
  }

  return {
    symbol,
    direction: draft.direction,
    entry_price_scaled: draft.entryScaled,
    stop_price_scaled: draft.stopScaled,
    target_price_scaled: draft.targetScaled,
    volume_lots_hundredths: draft.volumeLotsHundredths,
    risk_input_mode: draft.riskInputMode,
    risk_pct_bp: draft.riskPctBp,
  }
}

/**
 * **Boxes that have something in them which is not a number.** Found in a browser, not by a test.
 *
 * While he types, an unparseable box is simply "nothing yet" — a half-typed number is not a
 * mistake, and blanking the derived figures for a keystroke is the honest thing to do. At **save**
 * time the same `null` means something completely different: the value is being dropped.
 *
 * Typing `4408.253` into a target on gold — quoted to two decimals — left the digits sitting in the
 * box, saved the card, and stored **no target at all**. Nothing said so, on screen or on the card.
 * Every test passed: the payload was valid, because a null target is valid. That is UX rule 4 in
 * its quietest form, and the sixth session running that a browser has found what the suite could
 * not.
 *
 * Keyed by **column name**, so the message lands beside the box that caused it — the same shape
 * `fieldErrors` produces, and the same guard `ResultForm` already runs over its two money boxes.
 */
export function positionErrors(position: PositionForm): Record<string, string> {
  const scale = position.instrument?.price_scale ?? 100
  const { texts } = position

  const found: Record<string, string> = {}
  const note = (column: string, message: string | null): void => {
    if (message !== null) found[column] = message
  }

  note('entry_price_scaled', explainPrice(texts.entry, scale))
  note('stop_price_scaled', explainPrice(texts.stop, scale))
  note('target_price_scaled', explainPrice(texts.target, scale))
  note('volume_lots_hundredths', explainScaled(texts.volume, HUNDREDTHS_SCALE, 'volume'))
  // A risk percentage that will not parse is stored as 0% otherwise — a card recording that he
  // planned to risk nothing, which is not what he typed.
  note('risk_pct_bp', explainScaled(texts.riskPct, HUNDREDTHS_SCALE, 'percentage'))

  return found
}

/**
 * **A trade stores the risk of the size it sent — and when no size was sent, no risk.**
 *
 * `data-integrity-reviewer`, 11c′. A trade's `risk_pct_bp` means *what the volume he really sent came
 * to* (D-083), and the form keeps it in step as the volume is typed. But the draft opens seeded at the
 * plan default of 1.00%, so a trade saved with an entry and a stop and **no volume** stored
 * `risk_pct_bp = 100` and `risk_input_mode = PERCENT` — a risk nobody chose and no trade ran, on a
 * form that never shows either value. It is the non-zero cousin of absence-as-zero, which the guard
 * names as outside its reach, and it is exactly the column the plan-versus-trade comparison will read.
 *
 * `TradeForm` runs this and `PlanForm` does not: on a plan the same 1.00% is on screen in the Risk %
 * box, so it is a value he can see and change rather than one invented behind his back.
 */
export function riskOfTheSizeSent(payload: Partial<CardPayload>): Partial<CardPayload> {
  if (payload.volume_lots_hundredths !== null && payload.volume_lots_hundredths !== undefined) return payload
  return { ...payload, risk_pct_bp: null, risk_input_mode: null }
}

/**
 * **An empty Risk % box on a card that has a position refuses the save** — for the form that
 * renders that box, which is why this is its own function rather than a line in `positionErrors`.
 *
 * While he types, `useRiskDraft` reads an empty box as zero: the recomputation needs a number, and
 * the box with the caret keeps its own (empty) text, so nothing false is on screen. At save the same
 * zero would be stored as *"planned to risk 0%"* — a number he never typed, and the reopened card
 * would show `0.00` where he left a blank. That is D-101's class exactly: absence wearing a value
 * the schema accepts (`RiskPctBpSchema` allows zero, legitimately). Found by the absence-as-zero
 * guard on 11c′, which is the only reason it was looked at.
 *
 * `PlanForm` runs it and `TradeForm` does not: a trade has no risk box — its percentage is derived
 * from the volume he typed (D-083) — so a refusal there would name a field that is not on screen.
 */
export function blankRiskError(position: PositionForm): Record<string, string> {
  if (!position.hasPosition || position.texts.riskPct.trim() !== '') return {}
  return { risk_pct_bp: 'Enter the risk as a percentage — an empty box would be saved as 0%.' }
}

/**
 * The five boxes both kinds share. The third slot of the top row is the parent's — a timeframe on
 * either card, nothing at all in a calculator that saves nothing.
 */
export function PositionFields({
  position,
  errors,
  children,
}: {
  position: PositionForm
  errors: Record<string, string>
  children?: ReactNode
}) {
  if (position.instruments.length === 0) return <NoInstruments />

  const scale = position.instrument?.price_scale ?? 100

  return (
    <RiskGroup legend="Position">
      <RiskRow>
        <SymbolField
          value={position.symbol}
          onChange={position.setSymbol}
          instruments={position.instruments}
          {...(errors.symbol !== undefined ? { error: errors.symbol } : {})}
        />
        <DirectionField
          value={position.draft.direction}
          onChange={position.setDirection}
          {...(errors.direction !== undefined ? { error: errors.direction } : {})}
        />
        {children}
      </RiskRow>

      <RiskRow>
        <PriceField
          label="Entry"
          priceScale={scale}
          value={position.texts.entry}
          onChange={(text) => { position.setText('entry', text) }}
          {...(errors.entry_price_scaled !== undefined
            ? { error: errors.entry_price_scaled }
            : {})}
        />
        <PriceField
          label="Stop"
          priceScale={scale}
          value={position.texts.stop}
          onChange={(text) => { position.setText('stop', text) }}
          {...(errors.stop_price_scaled !== undefined ? { error: errors.stop_price_scaled } : {})}
        />
        <PriceField
          label="Target"
          priceScale={scale}
          value={position.texts.target}
          onChange={(text) => { position.setText('target', text) }}
          {...(errors.target_price_scaled !== undefined
            ? { error: errors.target_price_scaled }
            : {})}
        />
      </RiskRow>
    </RiskGroup>
  )
}

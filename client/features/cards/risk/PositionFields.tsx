import { useId, type ReactNode } from 'react'

import { useWords } from '../../../app/locale/useWords.ts'
import { RISK_WORDS } from './locale/index.ts'
import type { FieldFocus } from '../kinds/types.ts'
import type { PositionForm } from './PositionForm.tsx'
import {
  DirectionField,
  PriceField,
  RiskGroup,
  RiskRow,
  SymbolField,
} from './RiskFields.tsx'
import { NoInstruments, PickSymbolFirst } from './RiskNotices.tsx'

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

/**
 * **Exactly what `PositionFields` reads — and nothing about saving.**
 *
 * It used to take a whole `PositionForm`, which is a *card's* form: a draft fingerprint, a baseline, a
 * restore, whether the card has a position. None of that is read here, and a parent that saves nothing
 * — the scratch calculator, Part 4 §18 — has none of it to give. Part 4 says that if the component
 * cannot serve both parents without a flag, the seam is wrong; this narrowing is the seam moved, so
 * that a card form and a calculator each supply the same eight things and the boxes cannot tell which.
 */
export type PositionFieldsSource = Pick<
  PositionForm,
  'instruments' | 'instrument' | 'symbol' | 'setSymbol' | 'direction' | 'draft' | 'texts' | 'setText' | 'setDirection'
>

/**
 * The five boxes both kinds share. The third slot of the top row is the parent's — a timeframe on
 * either card, and nothing in the calculator, whose account size moved to its risk group on 11d
 * because it describes the account rather than the position.
 */
export function PositionFields({
  position,
  errors,
  children,
  entryAside,
  priceNotes,
  targetPress,
  underPrices,
  focus,
}: {
  position: PositionFieldsSource
  errors: Record<string, string>
  children?: ReactNode
  /**
   * A line that belongs to the entry — the plan's «قیمت لحظه‌ای» (PLAN-2 item 1); the parent's. Drawn **above** the
   * three prices since PLAN-3, so Tab runs entry → stop → target → size with no stop between them (S3).
   */
  entryAside?: ReactNode
  /** A line under each price — where a built plan's figure came from (PLAN-3, P2); the parent's. Text, never a stop of Tab. */
  priceNotes?: { readonly entry: ReactNode; readonly stop: ReactNode; readonly target: ReactNode } | undefined
  /** A press on the target's label line, before the prices in the tree (S3) — the plan's «+ هدف دوم»; the parent's (D-1236). */
  targetPress?: ReactNode
  /** A row under the prices and their notes — the plan's second target and its halves; the parent's (D-1236). */
  underPrices?: ReactNode
  /** The box to open on (PLAN-2 item 2: the send dialog's «اصلاح») — absent, none of these. */
  focus?: FieldFocus | undefined
}) {
  const words = useWords(RISK_WORDS).position
  const pickNoteId = useId()
  if (position.instruments.length === 0) return <NoInstruments />

  /**
   * **Null until a symbol is chosen, and nothing stands in for it** (D-273, D-305). This was
   * `?? 100` — gold's scale, reachable only once a default could be absent. With two instruments and
   * none picked the three price boxes are inert, and one line under them says why.
   */
  const scale = position.instrument?.price_scale ?? null

  return (
    <RiskGroup legend={words.legend}>
      <RiskRow>
        <SymbolField
          value={position.symbol}
          onChange={position.setSymbol}
          instruments={position.instruments}
          autoFocus={focus === 'symbol'}
          {...(errors.symbol !== undefined ? { error: errors.symbol } : {})}
        />
        <DirectionField
          value={position.direction}
          onChange={position.setDirection}
          autoFocus={focus === 'direction'}
          {...(errors.direction !== undefined ? { error: errors.direction } : {})}
        />
        {children}
      </RiskRow>

      {entryAside}
      {targetPress}
      <RiskRow>
        <PriceField
          label={words.entry}
          priceScale={scale}
          inertNote={pickNoteId}
          value={position.texts.entry}
          autoFocus={focus === 'entry'}
          onChange={(text) => { position.setText('entry', text) }}
          {...(errors.entry_price_scaled !== undefined
            ? { error: errors.entry_price_scaled }
            : {})}
        />
        <PriceField
          label={words.stop}
          priceScale={scale}
          inertNote={pickNoteId}
          value={position.texts.stop}
          autoFocus={focus === 'stop'}
          onChange={(text) => { position.setText('stop', text) }}
          {...(errors.stop_price_scaled !== undefined ? { error: errors.stop_price_scaled } : {})}
        />
        <PriceField
          label={words.target}
          priceScale={scale}
          inertNote={pickNoteId}
          value={position.texts.target}
          autoFocus={focus === 'target'}
          onChange={(text) => { position.setText('target', text) }}
          {...(errors.target_price_scaled !== undefined
            ? { error: errors.target_price_scaled }
            : {})}
        />
      </RiskRow>
      {priceNotes !== undefined && (
        <RiskRow>
          <span data-price-note="entry">{priceNotes.entry}</span>
          <span data-price-note="stop">{priceNotes.stop}</span>
          <span data-price-note="target">{priceNotes.target}</span>
        </RiskRow>
      )}
      {underPrices}
      {scale === null && <PickSymbolFirst id={pickNoteId} />}
    </RiskGroup>
  )
}

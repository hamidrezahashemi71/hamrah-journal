import { useState } from 'react'

import { definitionFor } from '../../../../shared/instrument-definition.ts'
import type { Instrument } from '../../../../shared/schemas/instrument.ts'
import type { Card } from '../../../../shared/schemas/card.ts'
import type { CardSeed } from '../kinds/types.ts'
import { cardHasPosition, shownPosition, valuesOf } from './positionRules.ts'
import { resolveSymbol } from './symbol.ts'
import type { Direction } from './types.ts'
import { newRiskDefault, type ProposedCeiling, type RiskDefault } from './defaultRisk.ts'
import { useRiskDraft, type RiskForm } from './useRiskDraft.ts'

/**
 * **The card half of a position form** — the state a `#plan` or `#trade` form keeps about its
 * position: what the boxes hold, whether the card has a position at all, and what a draft restores.
 *
 * Split three ways on 11c″, moved rather than rewritten: the boxes are `PositionFields.tsx` (which
 * carries the note on why there is no `mode` anywhere here), and what the form sends and refuses is
 * `positionRules.ts`.
 */

export interface PositionForm extends RiskForm {
  /**
   * **The symbol the box shows, which is always the symbol the save writes** — see `resolveSymbol`.
   * Null exactly when the card has no position.
   */
  readonly symbol: string | null
  readonly setSymbol: (symbol: string | null) => void
  /**
   * **The direction the box shows, which is always the direction the save writes** — see
   * `shownPosition`. Null exactly when the card has no position (D-120). `texts` is the shown text in
   * the same sense: the risk boxes are empty until the card has a position.
   */
  readonly direction: Direction | null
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
  /** What a new position on this symbol starts at now — a pasted block's lots are held under it (SCAN-2, D-1267). */
  readonly riskDefault: RiskDefault
  /** The balance the percentage is measured against — the card's frozen one, else the current one. */
  readonly balanceMinor: number | null
  /** The boxes as raw text, for the card draft (D-065). */
  readonly draftValues: Record<string, string>
  /** The same values as the form opened with, so "nothing was typed" stays distinguishable. */
  readonly baselineValues: Record<string, string>
  readonly restoreFromDraft: (values: Record<string, string>) => void
}

/** A kept draft's `proposed` before he picked a symbol — a blank would read as absent. */
const NO_SYMBOL = '-'

interface UsePositionFormOptions {
  readonly card: Card | undefined
  /** A new card's starting values (`record.ts`). Ignored when `card` is set. */
  readonly seed?: CardSeed | undefined
  readonly instruments: readonly Instrument[]
  /**
   * The account's derived balance, for a new card — `null` when it is not known yet. An existing
   * card uses its own frozen figure instead (Part 3 §14).
   */
  readonly balanceMinor: number | null
  /** The account's own per-trade limit — a new draft's default never above it (RISK-FRAME-1, D-1207). Null: none set, or not loaded. */
  readonly accountRiskBp: number | null
  /** A new #plan's alone (SIZE-CEIL-1, D-1255): the symbol's ceiling as the guard last said it, null while it says none. */
  readonly ceilingOf?: ((symbol: string) => ProposedCeiling | null) | undefined
}

export function usePositionForm({
  card,
  seed,
  instruments,
  balanceMinor,
  accountRiskBp,
  ceilingOf,
}: UsePositionFormOptions): PositionForm {
  /**
   * What the boxes open with: the saved card, else a seed, else nothing. A seed describes a position
   * (the plan's), so a seeded form opens *with* one, exactly as an edited card that had one does.
   */
  const opening: Card | CardSeed | undefined = card ?? seed

  /** The symbol he picked, or the one the card opened with. Null until one of those happens. */
  const [chosenSymbol, setChosenSymbol] = useState<string | null>(opening?.symbol ?? null)

  /**
   * **Set by every position control, and never inferred.**
   *
   * The alternative — working out afterwards whether a position exists by looking at which boxes
   * are full — is what dropped a chosen direction and a typed risk percentage on the floor. A
   * dropdown left at its default and a dropdown deliberately set to the same value are
   * indistinguishable in the value; they differ only in what happened, so what happened is what is
   * recorded. Form state, and it dies with the form.
   *
   * Three states rather than a boolean, because choosing "—" in the Symbol box is a decision too:
   * *this card has no position*, which must win over one the card arrived with.
   */
  const [intent, setIntent] = useState<PositionIntent>('UNTOUCHED')
  const cameWithPosition = opening !== undefined && cardHasPosition(opening)
  const hasPosition = intent === 'SET' || (intent === 'UNTOUCHED' && cameWithPosition)

  const { working: workingSymbol, shown: symbol } = resolveSymbol({
    hasPosition,
    chosen: chosenSymbol,
    instruments,
  })
  const instrument = definitionFor(instruments, workingSymbol)

  /**
   * **The balance the percentage is measured against**, and the one place Part 3 §14's column earns
   * its existence: an existing card uses the balance frozen when it was saved, not today's. A plan
   * made at $10,000 risking 1% must not read 0.83% once the account reaches $12,000 — a figure that
   * was never true and that nobody chose.
   */
  const denominatorMinor = card?.balance_at_plan_minor ?? balanceMinor
  const riskDefault = newRiskDefault(instrument, accountRiskBp, ceilingOf, denominatorMinor)
  const risk = useRiskDraft({ instrument, balanceMinor: denominatorMinor, card: opening, riskDefault })

  // What the boxes show — the draft's own values once there is a position, blanks before (D-120).
  const shown = shownPosition(risk, hasPosition)

  // Captured once. Recomputing it each render would make the draft's "has anything been typed?"
  // fingerprint chase the form's own state around (see `CardFormFrame`'s `initialTime`).
  // What the boxes' text does not say (`HeldRisk`, D-1255): a blank box alone would restore as one he emptied.
  const values = {
    ...valuesOf(shown.texts, symbol, shown.direction),
    ...(hasPosition && risk.draft.riskPctBp === null ? { unasked: '1' } : {}),
    ...(hasPosition && ceilingOf !== undefined && risk.atDefault ? { proposed: symbol ?? NO_SYMBOL } : {}),
  }
  const [baselineValues] = useState<Record<string, string>>(values)

  return {
    ...risk,
    texts: shown.texts,
    direction: shown.direction,
    setText: (field, text) => {
      setIntent('SET')
      risk.setText(field, text)
    },
    setDirection: (direction) => {
      setIntent('SET')
      risk.setDirection(direction)
    },
    hasPosition,
    // The label says where a figure on screen came from — never under the blank box a card with no position shows.
    riskFromSymbol: hasPosition && risk.riskFromSymbol,
    balanceKnown: denominatorMinor !== null,
    balanceMinor: denominatorMinor,
    riskDefault,
    symbol,
    setSymbol: (next) => {
      // "—" is "no position on this card", not "a position with no instrument" — which would be
      // prices with nothing to say what scale they are in (D-088).
      if (next === null) {
        setIntent('CLEARED')
      } else {
        setIntent('SET')
        setChosenSymbol(next)
      }
      /**
       * **Changing the instrument empties the prices, and that is correctness rather than
       * convenience.** `439412` is 4394.12 at gold's scale of 100 and 4.39412 at a five-decimal
       * pair's 100000 — the same integer, a different price. Carrying the digits across would
       * silently reinterpret every one of them. Choosing "—" empties them for the plainer reason
       * that a card with no position should not be showing prices.
       */
      // From no symbol at all there is no price to reinterpret, so the risk he typed stays (D-305).
      if (next !== workingSymbol && workingSymbol !== null) risk.reset()
    },
    instrument,
    instruments,
    draftValues: values,
    baselineValues,
    restoreFromDraft: (values) => {
      /**
       * **A restored draft carries a position exactly when its Symbol box was not empty** — because
       * the box now shows a symbol if and only if the card has a position (`resolveSymbol`), so the
       * draft's symbol *is* the record of that decision, written at the time.
       *
       * Marking every restore as a position would be the dropped-direction bug wearing a third hat:
       * a draft of a words-only plan would arrive claiming a position and write a symbol and a
       * direction he never chose. And comparing the draft against the opening values, which this
       * used to do, answered a different question — *did anything change?* — which a draft of prose
       * alone also answers yes to.
       */
      const restoredSymbol = values.symbol ?? ''
      // A draft of words alone brings no figure back: the risk stays at its default, for the symbol he picks next (D-1255).
      if ([restoredSymbol, values.direction, values.entry, values.stop, values.target, values.volume, values.riskPct].every((text) => (text ?? '') === '')) {
        setIntent('CLEARED')
        risk.reset()
        return
      }
      if (restoredSymbol === '') {
        setIntent('CLEARED')
      } else {
        setIntent('SET')
        setChosenSymbol(restoredSymbol)
      }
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
        // The restored symbol's scale, not this render's: `instrument` is still the one before the
        // restore, and with two rows it may be none at all (D-305). No row, no price parsed.
        definitionFor(instruments, restoredSymbol)?.price_scale ?? null,
        { unasked: values.unasked === '1', proposed: values.proposed === (restoredSymbol || NO_SYMBOL), symbol: restoredSymbol === '' ? null : restoredSymbol },
      )
    },
  }
}

/**
 * What the form knows about whether this card has a position: nothing yet (so the card's own answer
 * stands), a position control was used, or "—" was chosen in the Symbol box.
 */
type PositionIntent = 'UNTOUCHED' | 'SET' | 'CLEARED'

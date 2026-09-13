import { useState } from 'react'

import type { InstrumentSpec } from '../../../../shared/risk.ts'
import type { Card } from '../../../../shared/schemas/card.ts'
import type { CardSeed } from '../kinds/types.ts'
import {
  formatMoneyOrEmpty,
  formatScaledOrEmpty,
  HUNDREDTHS_SCALE,
  parsePositiveScaled,
  parseRiskMoneyMinor,
  parseRiskPctBp,
} from './format.ts'
import { applyEdit, derive, initialDraft } from './recompute.ts'
import { draftFromTexts, openingDraft } from './draftFrom.ts'
import type { Direction, RiskContext, RiskDerived, RiskDraft, RiskEdit } from './types.ts'

/**
 * The risk form's state: one `RiskDraft` of integers, and the text of each box beside it.
 *
 * ## Why the text is held as well as the value
 *
 * The draft is the single source of truth, and every box's text is re-derived from it after each
 * edit — that is what makes stop, target and volume **move on screen** when the entry moves, which
 * is Part 2 §11's whole recomputation table.
 *
 * The one exception is the box being typed in, which keeps its raw text. Without that, typing
 * `4394.1` would be parsed to `439410` and re-rendered as `4394.10`, putting a `0` under his caret
 * that he did not type. The rule in one line: **the draft owns every box except the one with the
 * caret in it.**
 *
 * ## Nothing derived is stored
 *
 * `derive()` runs during render, never in an effect and never into state — the risk, the percentage
 * and the R:R are functions of the draft, exactly as the account balance is a function of the
 * result cards (D-003). Storing them would be the same defect one level down.
 */

export type RiskFieldName = 'entry' | 'stop' | 'target' | 'volume' | 'riskPct' | 'riskMoney'

export type RiskTexts = Record<RiskFieldName, string>

const EMPTY_TEXTS: RiskTexts = {
  entry: '',
  stop: '',
  target: '',
  volume: '',
  riskPct: '',
  riskMoney: '',
}

export interface RiskForm {
  readonly draft: RiskDraft
  readonly texts: RiskTexts
  /** `null` when there is no instrument to scale anything by — see `RiskFields`. */
  readonly derived: RiskDerived | null
  readonly setText: (field: RiskFieldName, text: string) => void
  readonly setDirection: (direction: Direction) => void
  /** Put a saved draft's raw text back, without replaying it through the recomputation. */
  readonly restore: (texts: Partial<RiskTexts>, direction: Direction) => void
  /** Everything empty again — what a change of instrument leaves behind. See `RiskFields`. */
  readonly reset: () => void
  /**
   * **The balance under the percentage changed**: hold the risk he typed — in percent or in money,
   * whichever he typed last — and resize against the new one.
   *
   * Only a parent whose balance is typed needs this: the scratch calculator, where *"what if the
   * account were 20,000?"* is the point (Part 4 §18). A card's balance is the derived one, or the one
   * frozen on it, and never moves while the form is open. Without it the Size shown would still be
   * the size for the previous account — the screen disagreeing with the boxes above it.
   */
  readonly rebase: (balanceMinor: number | null) => void
}

interface UseRiskDraftOptions {
  /** The instrument the prices are scaled by, or null when none could be resolved. */
  readonly instrument: InstrumentSpec | null
  /**
   * The balance the risk percentage is measured against, or `null` when it is not known yet.
   *
   * On a new card this is the account's derived balance. On an existing one it is the card's own
   * `balance_at_plan_minor` — the denominator that was current when the plan was made (Part 3 §14).
   * Recomputing against today's balance would report a percentage that was never true.
   *
   * **Null is not zero.** A prop account can be at zero, so the two cannot share a value; see
   * `RiskContext.balanceMinor` for which figures go quiet when it is unknown.
   */
  readonly balanceMinor: number | null
  /** The saved card being edited, or a new card's seed (`record.ts`), or undefined for a blank one. */
  readonly card: Card | CardSeed | undefined
}

export function useRiskDraft({ instrument, balanceMinor, card }: UseRiskDraftOptions): RiskForm {
  const scale = instrument?.price_scale ?? HUNDREDTHS_SCALE
  const context: RiskContext | null = instrument === null ? null : { instrument, balanceMinor }

  const [draft, setDraft] = useState<RiskDraft>(() => openingDraft(card, context))
  const [texts, setTexts] = useState<RiskTexts>(() => textsFor(openingDraft(card, context), scale, context))

  function apply(field: RiskFieldName, text: string): void {
    // No instrument means no scale, so there is nothing to parse the text into. The box still
    // accepts what he types; it simply cannot become a number yet.
    if (context === null) {
      setTexts((current) => ({ ...current, [field]: text }))
      return
    }

    const next = applyEdit(draft, editFor(field, text, context.instrument.price_scale), context)
    setDraft(next)
    // Every box re-derived from the new draft, except the one holding the caret.
    setTexts({ ...textsFor(next, context.instrument.price_scale, context), [field]: text })
  }

  return {
    draft,
    texts,
    derived: context === null ? null : derive(draft, context),
    setText: apply,
    setDirection: (direction) => {
      // §11's table does not list `direction`, so it recomputes nothing — silently mirroring two
      // prices he typed because he corrected a dropdown is the form fighting him (D-082). A stop
      // left on the wrong side is refused loudly at the schema, where he can see it.
      setDraft((current) => ({ ...current, direction }))
    },
    restore: (restored, direction) => {
      const merged = { ...EMPTY_TEXTS, ...restored }
      setDraft(draftFromTexts(merged, direction, scale))
      setTexts(merged)
    },
    reset: () => {
      const empty = initialDraft(draft.direction)
      setDraft(empty)
      setTexts(textsFor(empty, scale, context))
    },
    rebase: (nextBalanceMinor) => {
      if (instrument === null) return
      const next: RiskContext = { instrument, balanceMinor: nextBalanceMinor }
      const typedMoneyMinor = parseRiskMoneyMinor(texts.riskMoney)
      // §11's own rows, replayed against the new balance: the one he typed stays, the size moves.
      const edit: RiskEdit =
        draft.riskInputMode === 'MONEY' && typedMoneyMinor !== null
          ? { field: 'RISK_MONEY', riskMinor: typedMoneyMinor }
          : { field: 'RISK_PCT', riskPctBp: draft.riskPctBp }
      const rebased = applyEdit(draft, edit, next)
      setDraft(rebased)
      setTexts(textsFor(rebased, instrument.price_scale, next))
    },
  }
}

/**
 * What each box shows, given the draft. The inverse of the parsers in `format.ts`.
 *
 * The money box is the interesting one: it shows the **realised** risk — what the volume actually
 * puts at stake after it was floored to the lot step — never the budget that was asked for (§5
 * rule 2). The two differ by the rounding, and the intended figure is the one that would mislead.
 */
function textsFor(draft: RiskDraft, scale: number, context: RiskContext | null): RiskTexts {
  const riskActualMinor = context === null ? null : derive(draft, context).riskActualMinor

  return {
    entry: formatScaledOrEmpty(draft.entryScaled, scale),
    stop: formatScaledOrEmpty(draft.stopScaled, scale),
    target: formatScaledOrEmpty(draft.targetScaled, scale),
    volume: formatScaledOrEmpty(draft.volumeLotsHundredths, HUNDREDTHS_SCALE),
    riskPct: formatScaledOrEmpty(draft.riskPctBp, HUNDREDTHS_SCALE),
    riskMoney: formatMoneyOrEmpty(riskActualMinor),
  }
}

/** One box's text, as the edit `applyEdit` understands. */
function editFor(field: RiskFieldName, text: string, scale: number): RiskEdit {
  switch (field) {
    case 'entry':
      return { field: 'ENTRY', entryScaled: parsePositiveScaled(text, scale, 'price') }
    case 'stop':
      return { field: 'STOP', stopScaled: parsePositiveScaled(text, scale, 'price') }
    case 'target':
      return { field: 'TARGET', targetScaled: parsePositiveScaled(text, scale, 'price') }
    case 'volume':
      return {
        field: 'VOLUME',
        volumeLotsHundredths: parsePositiveScaled(text, HUNDREDTHS_SCALE, 'volume'),
      }
    // An empty risk box reads as zero, which is a real answer: risk nothing, size nothing. It is
    // also what he sees for the one keystroke it takes to retype the number.
    case 'riskPct':
      return { field: 'RISK_PCT', riskPctBp: parseRiskPctBp(text) ?? 0 }
    case 'riskMoney':
      return { field: 'RISK_MONEY', riskMinor: parseRiskMoneyMinor(text) ?? 0 }
  }
}

import { useState } from 'react'

import type { InstrumentSpec } from '../../../../shared/risk.ts'
import type { Card } from '../../../../shared/schemas/card.ts'
import {
  formatMoneyOrEmpty,
  formatScaledOrEmpty,
  HUNDREDTHS_SCALE,
  parsePositiveScaled,
  parseRiskMoneyMinor,
  parseRiskPctBp,
} from './format.ts'
import { applyEdit, derive, initialDraft } from './recompute.ts'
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
  readonly card: Card | undefined
}

export function useRiskDraft({ instrument, balanceMinor, card }: UseRiskDraftOptions): RiskForm {
  const scale = instrument?.price_scale ?? HUNDREDTHS_SCALE
  const context: RiskContext | null = instrument === null ? null : { instrument, balanceMinor }

  const [draft, setDraft] = useState<RiskDraft>(() => draftFromCard(card))
  const [texts, setTexts] = useState<RiskTexts>(() => textsFor(draftFromCard(card), scale, context))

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

/**
 * The draft a card opens with.
 *
 * `targetTouched` starts **true whenever the card already has a target**, and that is the ruling
 * rather than a detail: reopening a saved 3R plan a week later and nudging the stop must not snap
 * the target back to 2R. The app offers a target to someone who has not chosen one; it does not
 * re-offer one to someone who has.
 */
function draftFromCard(card: Card | undefined): RiskDraft {
  const base = initialDraft(card?.direction ?? 'LONG')
  if (card === undefined) return base

  return {
    ...base,
    entryScaled: card.entry_price_scaled,
    stopScaled: card.stop_price_scaled,
    targetScaled: card.target_price_scaled,
    volumeLotsHundredths: card.volume_lots_hundredths,
    riskPctBp: card.risk_pct_bp ?? base.riskPctBp,
    riskInputMode: card.risk_input_mode ?? base.riskInputMode,
    targetTouched: card.target_price_scaled !== null,
  }
}

/**
 * A draft rebuilt from restored text, **parsed rather than replayed**.
 *
 * Replaying the boxes through `applyEdit` would re-run §11's recomputation and hand back numbers he
 * never saw — the entry alone would re-seed a stop. What was on screen when he closed the tab is
 * what has to come back.
 *
 * `targetTouched` is true whenever a target came back, for `draftFromCard`'s reason and erring the
 * same way: the cost of being wrong here is a target that stops following the stop, which is never
 * data loss.
 */
function draftFromTexts(texts: RiskTexts, direction: Direction, scale: number): RiskDraft {
  const base = initialDraft(direction)
  const targetScaled = parsePositiveScaled(texts.target, scale, 'price')

  return {
    ...base,
    entryScaled: parsePositiveScaled(texts.entry, scale, 'price'),
    stopScaled: parsePositiveScaled(texts.stop, scale, 'price'),
    targetScaled,
    volumeLotsHundredths: parsePositiveScaled(texts.volume, HUNDREDTHS_SCALE, 'volume'),
    riskPctBp: parseRiskPctBp(texts.riskPct) ?? base.riskPctBp,
    targetTouched: targetScaled !== null,
  }
}

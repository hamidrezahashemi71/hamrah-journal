import { useState } from 'react'

import type { InstrumentSpec } from '../../../../shared/risk.ts'
import type { Card } from '../../../../shared/schemas/card.ts'
import type { CardSeed } from '../kinds/types.ts'
import {
  HUNDREDTHS_SCALE,
  parsePositiveScaled,
  parseRiskMoneyMinor,
  parseRiskPctBp,
} from './format.ts'
import { applyEdit, derive, initialDraft, settleMoneyRequest } from './recompute.ts'
import { draftFromTexts, openingDraft } from './draftFrom.ts'
import { textsFor } from './texts.ts'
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
   * **He has left the Risk amount box**: show the request the card can record, and size to it — see
   * `settleMoneyRequest`.
   *
   * **A no-op unless he typed in that box since it last settled** — recorded as it happens, never
   * inferred. The first cut asked whether the box's text differed from the request, and that text is
   * stale on two paths `data-integrity-reviewer` found: a restored draft (drafts do not store it) and a
   * form opened before the instruments loaded. On both, merely tabbing through the box re-sized a
   * volume he had typed himself. D-101's lesson, once more: what he did is a fact about this session,
   * not something to reconstruct from the values left behind.
   */
  readonly settleRiskMoney: () => void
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
  /** Whether the Risk amount box holds money he typed and has not left yet. See `settleRiskMoney`. */
  const [moneyTyped, setMoneyTyped] = useState(false)

  /**
   * **The Risk amount box is derived at render, except while he is typing in it.** It is a function of
   * the draft and the balance (`textsFor`), so a stored copy could only ever be stale — and it was: a
   * restored draft left it blank, and a form opened before the instruments arrived never filled it in.
   */
  const shownTexts: RiskTexts = moneyTyped ? texts : { ...texts, riskMoney: textsFor(draft, scale, context).riskMoney }

  function apply(field: RiskFieldName, text: string): void {
    setMoneyTyped(field === 'riskMoney')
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
    texts: shownTexts,
    derived: context === null ? null : derive(draft, context),
    setText: apply,
    setDirection: (direction) => {
      // §11's table does not list `direction`, so it recomputes nothing — silently mirroring two
      // prices he typed because he corrected a dropdown is the form fighting him (D-082). A stop
      // left on the wrong side is refused loudly at the schema, where he can see it.
      setDraft((current) => ({ ...current, direction }))
    },
    restore: (restored, direction) => {
      setMoneyTyped(false)
      const merged = { ...EMPTY_TEXTS, ...restored }
      setDraft(draftFromTexts(merged, direction, scale))
      setTexts(merged)
    },
    reset: () => {
      setMoneyTyped(false)
      const empty = initialDraft(draft.direction)
      setDraft(empty)
      setTexts(textsFor(empty, scale, context))
    },
    settleRiskMoney: () => {
      if (!moneyTyped) return
      // With no balance there is no percentage to settle to: the typed money is its own budget, so the
      // box keeps showing it — clearing the flag here first blanked it, and the next account size typed
      // into the calculator then re-sized at 1.00% instead of his money (`data-integrity-reviewer`, 11d).
      if (context === null || context.balanceMinor === null) return
      setMoneyTyped(false)
      const settled = settleMoneyRequest(draft, context)
      setDraft(settled)
      setTexts(textsFor(settled, context.instrument.price_scale, context))
    },
    rebase: (nextBalanceMinor) => {
      if (instrument === null) return
      setMoneyTyped(false)
      const next: RiskContext = { instrument, balanceMinor: nextBalanceMinor }
      const typedMoneyMinor = parseRiskMoneyMinor(shownTexts.riskMoney)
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

import { hasPosition } from '../../../../shared/card-kinds/position.ts'
import type { Card } from '../../../../shared/schemas/card.ts'
import type { CardSeed } from '../kinds/types.ts'
import { HUNDREDTHS_SCALE, parsePositiveScaled, parseRiskPctBp } from './format.ts'
import { DEFAULT_RISK_PCT_BP, initialDraft, opensAtDefault } from './defaultRisk.ts'
import { applyEdit, volumeForRecordedRisk } from './recompute.ts'
import type { Direction, RiskContext, RiskDraft } from './types.ts'
import type { RiskTexts } from './riskForm.ts'

/**
 * Where a risk form's draft comes from when it opens — a saved card, a seed, or a restored draft.
 * Moved out of `useRiskDraft.ts` on 11c″, when that hook passed the ~250-line rule. `draftFromCard`
 * changed in one respect on the way (`?? null` on each column, because a seed is a `Partial<Card>`),
 * a no-op for a saved card; `draftFromTexts` moved as it was.
 */

/** The draft a card opens with — its own figures, a new one at `riskPctBp`; a target is never re-offered from the stop (D-835). */
function draftFromCard(card: Card | CardSeed | undefined, riskPctBp: number | null): RiskDraft {
  const base = initialDraft(card?.direction ?? 'LONG', riskPctBp)
  if (card === undefined) return base

  // A saved position with no percent never had one asked (a plan written under «پلن تازه نه», D-1255): it opens with none, not at 1.00 %.
  const unasked = 'id' in card && hasPosition(card) ? null : base.riskPctBp
  // `?? null` because a seed carries only some columns, and an absent one is an empty box.
  return {
    ...base,
    entryScaled: card.entry_price_scaled ?? null,
    stopScaled: card.stop_price_scaled ?? null,
    targetScaled: card.target_price_scaled ?? null,
    volumeLotsHundredths: card.volume_lots_hundredths ?? null,
    riskPctBp: card.risk_pct_bp ?? unasked,
    riskInputMode: card.risk_input_mode ?? base.riskInputMode,
  }
}

/**
 * The draft a form opens with — `draftFromCard`, plus one rule for a volume that arrived **without
 * the percentage it came to**.
 *
 * That is exactly a trade recorded from a plan: the seed carries the plan's volume and deliberately
 * not its `risk_pct_bp` (`record.ts`), because on a trade the stored percentage is what its size
 * came to against **its own** balance (D-083, D-113). So the volume is replayed as a volume edit,
 * which is §11's row for it, and the percentage is worked out rather than left at the 1.00% seed —
 * which `riskOfTheSizeSent` would otherwise keep, since a volume is present.
 *
 * With no balance yet the percentage cannot be worked out; the month page does not offer the button
 * until the balance has loaded, so that state is not reached from it.
 *
 * And one for a new plan whose seed brought prices and no size: at the ceiling it opens with the ceiling's lots (D-1255).
 */
export function openingDraft(card: Card | CardSeed | undefined, context: RiskContext | null, riskPctBp: number | null = DEFAULT_RISK_PCT_BP): RiskDraft {
  const draft = draftFromCard(card, riskPctBp)
  if (opensAtDefault(card) && context !== null && (context.budgetMinor ?? null) !== null) return { ...draft, volumeLotsHundredths: volumeForRecordedRisk(draft, context) }
  const percentageUnrecorded = (card?.risk_pct_bp ?? null) === null
  if (!percentageUnrecorded || draft.volumeLotsHundredths === null || context === null) return draft
  return applyEdit(draft, { field: 'VOLUME', volumeLotsHundredths: draft.volumeLotsHundredths }, context)
}

/**
 * A draft rebuilt from restored text, **parsed rather than replayed**.
 *
 * Replaying the boxes through `applyEdit` would re-run §11's recomputation and hand back numbers he
 * never saw. What was on screen when he closed the tab is what has to come back.
 *
 * `scale` is the **restored symbol's**, handed in by the caller, or null when that symbol is not in the
 * table — and then no price is parsed at all (D-305), rather than read at some other instrument's scale. `unasked` — the
 * draft held no percent because none was asked, which an emptied box's blank text does not say (D-1255).
 */
export function draftFromTexts(texts: RiskTexts, direction: Direction, scale: number | null, unasked = false): RiskDraft {
  const base = initialDraft(direction)

  return {
    ...base,
    ...pricesFromTexts(texts, scale),
    volumeLotsHundredths: parsePositiveScaled(texts.volume, HUNDREDTHS_SCALE, 'volume'),
    riskPctBp: unasked ? null : (parseRiskPctBp(texts.riskPct) ?? base.riskPctBp),
  }
}

/** The three prices of a restored draft, at `scale` — none at all without one. */
export function pricesFromTexts(
  texts: Pick<RiskTexts, 'entry' | 'stop' | 'target'>,
  scale: number | null,
): Pick<RiskDraft, 'entryScaled' | 'stopScaled' | 'targetScaled'> {
  const price = (text: string): number | null => (scale === null ? null : parsePositiveScaled(text, scale, 'price'))
  return { entryScaled: price(texts.entry), stopScaled: price(texts.stop), targetScaled: price(texts.target) }
}

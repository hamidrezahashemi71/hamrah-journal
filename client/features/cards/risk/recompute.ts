import {
  plannedRrHundredths,
  riskBudgetMinor,
  riskForVolumeMinor,
  riskPctBpOf,
  sizeForRisk,
  targetForR,
  type RiskRefusal,
} from '../../../../shared/risk.ts'
import type {
  Direction,
  RiskContext,
  RiskDerived,
  RiskDraft,
  RiskEdit,
} from './types.ts'

/** Re-exported so callers have one import for the whole risk module. */
export type { Direction, RiskContext, RiskDerived, RiskDraft, RiskEdit, RiskInputMode } from './types.ts'

/**
 * **Which field moves when another is edited.** `PHASE2_PLAN_CARD_SPEC.md` Part 2 §11.
 *
 * This is a specification, not a preference: unspecified, the recomputation direction is ambiguous
 * and the form fights whoever is typing. Every rule below maps to one row of §11's table and each has
 * its own test.
 *
 * Pure, and on the client rather than in `shared/`, per D-022's working rule: `shared/` is for pure
 * functions **both** sides need, and only the form needs this. The arithmetic it leans on is in
 * `shared/risk.ts`, because the server needs that.
 */

/** §11's default risk: 1.00%. The whole point of the feature is that this is the default path. */
export const DEFAULT_RISK_PCT_BP = 100

/**
 * §11's seeded stop: one whole price unit from the entry. Not a guess at a good stop — a starting
 * value he overwrites, placed so that the target and volume have something to derive from.
 */
const SEED_STOP_PRICE_UNITS = 1

/**
 * §11's target, in hundredths of R: 2.00R.
 *
 * **Literally 2R, as the table says, and worth flagging.** §11's `stop` row reads "target recomputes
 * to hold 2R" — so a target he had moved to 3R snaps back to 2R the next time he nudges the stop,
 * which sits awkwardly beside the `target` row's "the human is choosing a different reward". Holding
 * the *current* R multiple instead would preserve that choice and agree with the table in every
 * ordinary case, because 2R is the seed and most plans never move the target.
 *
 * Implemented literally anyway: the table is specification, and 2R is his own written minimum rule —
 * the one his data says he broke on 20 of 25 trades, which is the reason this feature exists. One
 * constant, so changing it after real use is a one-line decision.
 */
const TARGET_R_HUNDREDTHS = 200

export function initialDraft(direction: Direction = 'LONG'): RiskDraft {
  return {
    direction,
    entryScaled: null,
    stopScaled: null,
    targetScaled: null,
    volumeLotsHundredths: null,
    riskPctBp: DEFAULT_RISK_PCT_BP,
    riskInputMode: 'PERCENT',
  }
}

/** The volume that holds a given budget, or null where `shared/risk.ts` refuses to produce one. */
function volumeFor(draft: RiskDraft, budgetMinor: number, context: RiskContext): number | null {
  if (draft.entryScaled === null || draft.stopScaled === null) return null

  const sized = sizeForRisk({
    instrument: context.instrument,
    entryScaled: draft.entryScaled,
    stopScaled: draft.stopScaled,
    riskBudgetMinor: budgetMinor,
  })
  return sized.ok ? sized.volume_lots_hundredths : null
}

/** The volume that holds the risk percentage the draft already records. */
function volumeForRecordedRisk(draft: RiskDraft, context: RiskContext): number | null {
  return volumeFor(draft, riskBudgetMinor(draft.riskPctBp, context.balanceMinor), context)
}

/**
 * §11's defaults, applied the first time an entry exists to derive them from.
 *
 * The table says entry opens **empty** while stop is "entry ∓ 1.00" and target is "2R from entry" —
 * which cannot both be true at once, since there is no entry to measure from. So the seeding happens
 * here, on the edit that first supplies one. The `entry` row's "keep their distances" then governs
 * every edit after, and `applyEdit` chooses between the two on whether a stop already exists.
 */
function seedFromEntry(draft: RiskDraft, entryScaled: number, context: RiskContext): RiskDraft {
  const offset = SEED_STOP_PRICE_UNITS * context.instrument.price_scale
  const stopScaled = draft.direction === 'LONG' ? entryScaled - offset : entryScaled + offset
  const seeded: RiskDraft = {
    ...draft,
    entryScaled,
    stopScaled,
    targetScaled: targetForR(entryScaled, stopScaled, TARGET_R_HUNDREDTHS),
  }
  return { ...seeded, volumeLotsHundredths: volumeForRecordedRisk(seeded, context) }
}

/** Entry moves; stop and target move with it, keeping their signed distances (§11). */
function moveWithEntry(draft: RiskDraft, entryScaled: number, context: RiskContext): RiskDraft {
  const previousEntry = draft.entryScaled ?? entryScaled
  const shift = (price: number | null): number | null =>
    price === null ? null : price + (entryScaled - previousEntry)

  const moved: RiskDraft = {
    ...draft,
    entryScaled,
    stopScaled: shift(draft.stopScaled),
    targetScaled: shift(draft.targetScaled),
  }
  return { ...moved, volumeLotsHundredths: volumeForRecordedRisk(moved, context) }
}

/**
 * Apply one edit, doing **exactly** what §11's table says and nothing else.
 *
 * `DIRECTION` is the one field the table does not list, and so it changes nothing else — it does not
 * mirror the stop and target across the entry. That is deliberate: silently rewriting two prices he
 * typed because he corrected a dropdown is the form fighting him, which is the defect §11 exists to
 * prevent. A stop left on the wrong side is refused loudly at the schema instead, where he can see it.
 */
export function applyEdit(draft: RiskDraft, edit: RiskEdit, context: RiskContext): RiskDraft {
  switch (edit.field) {
    case 'DIRECTION':
      return { ...draft, direction: edit.direction }

    case 'ENTRY': {
      if (edit.entryScaled === null) return { ...draft, entryScaled: null }
      // Nothing to keep the distance of yet — so this is the seeding case, not the moving one.
      return draft.stopScaled === null
        ? seedFromEntry(draft, edit.entryScaled, context)
        : moveWithEntry(draft, edit.entryScaled, context)
    }

    case 'STOP': {
      const next: RiskDraft = { ...draft, stopScaled: edit.stopScaled }
      if (edit.stopScaled === null || next.entryScaled === null) return next

      // The target holds 2R, and the volume holds the risk percentage (§11).
      const retargeted: RiskDraft = {
        ...next,
        targetScaled: targetForR(next.entryScaled, edit.stopScaled, TARGET_R_HUNDREDTHS),
      }
      return { ...retargeted, volumeLotsHundredths: volumeForRecordedRisk(retargeted, context) }
    }

    // "nothing but R:R — the human is choosing a different reward", and R:R is derived.
    case 'TARGET':
      return { ...draft, targetScaled: edit.targetScaled }

    /**
     * He has taken manual control of size, so the recorded risk percentage becomes whatever that
     * volume actually risks.
     *
     * Writing `riskPctBp` — rather than leaving it and letting the percentage merely *display*
     * differently — is what makes the rest of the table consistent: the next entry or stop edit
     * recomputes the volume to hold `riskPctBp`, so a stale 1.00% sitting there would silently
     * discard the size he had just chosen by hand.
     */
    case 'VOLUME': {
      const next: RiskDraft = { ...draft, volumeLotsHundredths: edit.volumeLotsHundredths }
      const risked = realisedRiskMinor(next, context)
      if (risked === null) return next
      return { ...next, riskPctBp: riskPctBpOf(risked, context.balanceMinor) }
    }

    // "volume recomputes; prices untouched" — for both ways of saying the same thing.
    case 'RISK_PCT': {
      const next: RiskDraft = { ...draft, riskPctBp: edit.riskPctBp, riskInputMode: 'PERCENT' }
      return { ...next, volumeLotsHundredths: volumeForRecordedRisk(next, context) }
    }

    case 'RISK_MONEY': {
      // Sized from the money he typed, not from the percentage it round-trips to: the percentage is
      // a record of intent and may not divide exactly, and the budget he named is the real constraint.
      const next: RiskDraft = {
        ...draft,
        riskPctBp: riskPctBpOf(edit.riskMinor, context.balanceMinor),
        riskInputMode: 'MONEY',
      }
      return { ...next, volumeLotsHundredths: volumeFor(next, edit.riskMinor, context) }
    }
  }
}

function realisedRiskMinor(draft: RiskDraft, context: RiskContext): number | null {
  if (draft.entryScaled === null || draft.stopScaled === null) return null
  if (draft.volumeLotsHundredths === null) return null

  return riskForVolumeMinor({
    instrument: context.instrument,
    entryScaled: draft.entryScaled,
    stopScaled: draft.stopScaled,
    volumeLotsHundredths: draft.volumeLotsHundredths,
  })
}

/**
 * Why there is no volume, when the prices are complete enough that there ought to be one.
 *
 * Asked only in that case: an empty form has no volume either, and calling that a refusal would put
 * "this trade cannot be taken at this risk" in front of someone who has not finished typing.
 */
function refusalFor(draft: RiskDraft, context: RiskContext): RiskRefusal | null {
  if (draft.entryScaled === null || draft.stopScaled === null) return null
  if (draft.volumeLotsHundredths !== null) return null

  const sized = sizeForRisk({
    instrument: context.instrument,
    entryScaled: draft.entryScaled,
    stopScaled: draft.stopScaled,
    riskBudgetMinor: riskBudgetMinor(draft.riskPctBp, context.balanceMinor),
  })
  return sized.ok ? null : sized.reason
}

export function derive(draft: RiskDraft, context: RiskContext): RiskDerived {
  const riskActualMinor = realisedRiskMinor(draft, context)

  return {
    riskActualMinor,
    riskActualPctBp:
      riskActualMinor === null ? null : riskPctBpOf(riskActualMinor, context.balanceMinor),
    rrHundredths:
      draft.entryScaled === null || draft.stopScaled === null || draft.targetScaled === null
        ? null
        : plannedRrHundredths(draft.entryScaled, draft.stopScaled, draft.targetScaled),
    refusal: refusalFor(draft, context),
  }
}

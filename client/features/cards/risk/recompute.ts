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
 * **The seed, and only the seed** — see `targetTouched` in `types.ts` for the ruling that settled
 * §11's two contradictory rows. 11a implemented the `stop` row literally and recorded the
 * contradiction (D-082); 11c resolved it the other way, because the card exists to record what he
 * intended and 2R is a starting value rather than a rule the form enforces on him.
 *
 * Still one constant, and still 2R: it is his own written minimum, the one his data says he broke
 * on 20 of 25 trades, so it is the right thing to *offer*. Changing it after real use stays a
 * one-line decision.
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
    // Nothing has been chosen yet, so the 2R seed is still the app's to offer.
    targetTouched: false,
  }
}

/** The volume that holds a given budget, or null where `shared/risk.ts` refuses to produce one. */
function volumeFor(draft: RiskDraft, budgetMinor: number, context: RiskContext): number | null {
  if (draft.entryScaled === null || draft.stopScaled === null || context.weightBp === null) return null

  const sized = sizeForRisk({
    instrument: context.instrument,
    entryScaled: draft.entryScaled,
    stopScaled: draft.stopScaled,
    riskBudgetMinor: budgetMinor, weightBp: context.weightBp,
  })
  return sized.ok ? sized.volume_lots_hundredths : null
}

/**
 * The volume that holds the risk percentage the draft already records.
 *
 * `null` while the balance is unknown, because a percentage of an unknown number is not a budget.
 * Zero would be worse than nothing: it sizes every position at zero and reports the result as
 * "even the smallest lot risks more than that", which is a sentence about the stop being too wide.
 */
export function volumeForRecordedRisk(draft: RiskDraft, context: RiskContext): number | null {
  if (context.balanceMinor === null) return null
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

  /**
   * **A seeded stop at or below zero is not a stop, so nothing is seeded.**
   *
   * The entry arrives one keystroke at a time — `4`, `43`, `439`, `4394` — and a LONG entry below
   * 1.00 price unit puts the seeded stop at zero or negative. `ScaledPriceSchema` requires a
   * positive price and the DDL CHECK agrees, so the form would be showing him a stop of `-0.96`
   * that the save is guaranteed to refuse. Leaving the stop empty for one keystroke is the honest
   * answer, and the next keystroke seeds it — `applyEdit` takes the seeding branch again while the
   * stop is still null.
   */
  if (stopScaled <= 0) return { ...draft, entryScaled }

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

    /**
     * The volume holds the risk percentage, always. The target holds 2R **only while it is still
     * the app's seed** — see `targetTouched` in `types.ts`.
     *
     * §11's `stop` row says the target recomputes to 2R and its `target` row says a target edit is
     * the human choosing a different reward; the two cannot both hold after he has moved it. The
     * ruling is that his choice wins: once he has typed in the target, moving the stop changes the
     * **R:R he is being shown**, not the target he chose. Rewriting a hand-picked 3R target because
     * he nudged a stop would destroy the one thing a plan card is for.
     */
    case 'STOP': {
      const next: RiskDraft = { ...draft, stopScaled: edit.stopScaled }
      if (edit.stopScaled === null || next.entryScaled === null) return next

      const retargeted: RiskDraft = draft.targetTouched
        ? next
        : {
            ...next,
            targetScaled: targetForR(next.entryScaled, edit.stopScaled, TARGET_R_HUNDREDTHS),
          }
      return { ...retargeted, volumeLotsHundredths: volumeForRecordedRisk(retargeted, context) }
    }

    /**
     * "nothing but R:R — the human is choosing a different reward", and R:R is derived.
     *
     * **And the target stops following the stop, from here on.** Clearing it counts too: emptying
     * the box is a decision that this plan has no target, and a later stop edit resurrecting a 2R
     * one would be the same silent rewrite in a different disguise.
     */
    case 'TARGET':
      return { ...draft, targetScaled: edit.targetScaled, targetTouched: true }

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
      // The volume itself is a fact and is kept regardless; only the percentage it works out to
      // needs a balance to be a percentage *of*.
      if (risked === null || context.balanceMinor === null) return next
      return { ...next, riskPctBp: riskPctBpOf(risked, context.balanceMinor, context.weightBp) } // the base, under a weight (CTX-1)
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
        // A sum of money is its own budget, so the size still works with no balance — it is only
        // the percentage that has nothing to be a percentage of.
        riskPctBp:
          context.balanceMinor === null
            ? draft.riskPctBp
            : riskPctBpOf(edit.riskMinor, context.balanceMinor),
        riskInputMode: 'MONEY',
      }
      return { ...next, volumeLotsHundredths: volumeFor(next, edit.riskMinor, context) }
    }
  }
}

/**
 * **A risk said in money, settled to what the card can record.** 11d — the owner's ruling on A1's
 * fifth finding.
 *
 * The card stores the request as basis points of the balance. Money that is not a whole basis point
 * cannot come back: 150.37 of 10,000.00 is 1.5037%, it is stored as 1.50%, and it reopened as a
 * different number with nothing on screen to say why. On a 19,900 account a basis point is $1.99, so
 * nearly every round amount he types lands between two.
 *
 * So when he **leaves** the Risk amount box, the request becomes the percentage `RISK_MONEY` already
 * recorded, and the size follows it — §11's row 5, replayed at the precision the card holds. While the
 * caret is in the box nothing moves (D-096). On a card, what he sees after leaving is exactly what saves —
 * a card shows the risk boxes only once the balance is known. With no balance (the calculator's empty
 * account size) there is no percentage to settle to, and the typed money stays as it is.
 *
 * The mode stays `MONEY`: he still said it in money, and the card still records that (§11).
 */
export function settleMoneyRequest(draft: RiskDraft, context: RiskContext): RiskDraft {
  return { ...draft, volumeLotsHundredths: volumeForRecordedRisk(draft, context) }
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
  // Not a refusal. "This trade cannot be taken at this risk" is a claim about the stop, and saying
  // it because the balance has not arrived would be a confident answer to a question not yet asked.
  if (context.balanceMinor === null || context.weightBp === null) return null

  const sized = sizeForRisk({
    instrument: context.instrument,
    entryScaled: draft.entryScaled,
    stopScaled: draft.stopScaled,
    riskBudgetMinor: riskBudgetMinor(draft.riskPctBp, context.balanceMinor), weightBp: context.weightBp,
  })
  return sized.ok ? null : sized.reason
}

export function derive(draft: RiskDraft, context: RiskContext): RiskDerived {
  const riskActualMinor = realisedRiskMinor(draft, context)

  return {
    riskActualMinor,
    // Money and R:R survive an unknown balance; a percentage of an unknown number does not.
    riskActualPctBp:
      riskActualMinor === null || context.balanceMinor === null
        ? null
        : riskPctBpOf(riskActualMinor, context.balanceMinor),
    rrHundredths:
      draft.entryScaled === null || draft.stopScaled === null || draft.targetScaled === null
        ? null
        : plannedRrHundredths(draft.entryScaled, draft.stopScaled, draft.targetScaled),
    refusal: refusalFor(draft, context),
  }
}

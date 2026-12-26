import { describe, expect, it } from 'vitest'

import type { InstrumentSpec } from '../../../../shared/risk.ts'
import {
  applyEdit,
  derive,
  initialDraft,
  DEFAULT_RISK_PCT_BP,
  type RiskContext,
  type RiskDraft,
} from './recompute.ts'
import { editFor } from './editFor.ts'
import { placeEntryKeepingStop } from './quoteEntry.ts'
import { recordedPctBp } from './texts.ts'

/**
 * **One test per row of `PHASE2_PLAN_CARD_SPEC.md` Part 2 §11**, plus its defaults table.
 *
 * The table is the difference between a form that helps and one that fights whoever is typing, so
 * each rule is asserted on its own and the expected values were worked by hand (SPEC.md §6).
 *
 * **Since PLAN-3 (D-835) nothing is seeded from the entry**: no stop one price unit away, no 2R target. The plan the
 * rows below start from is typed — the same figures the seed used to give — and the defaults table says so.
 * Red-proof, against this file alone: `firstEntry` putting back a stop one unit below turned the two «seeds nothing»
 * cases red.
 */
const XAUUSD: InstrumentSpec = {
  price_scale: 100,
  value_per_unit_minor: 10_000,
  lot_step: 1,
  min_lot: 1,
}

/** $10,000.00. Every figure below is worked against this balance. */
const CONTEXT: RiskContext = { instrument: XAUUSD, balanceMinor: 1_000_000 }

const ENTRY = 439_412 // 4394.12

/** A typed LONG plan: entry 4394.12, stop 4393.12 (1.00 away), target 4396.12 (2.00 away), volume for 1%. */
function seeded(): RiskDraft {
  const entered = applyEdit(initialDraft('LONG'), { field: 'ENTRY', entryScaled: ENTRY }, CONTEXT)
  const stopped = applyEdit(entered, { field: 'STOP', stopScaled: 439_312 }, CONTEXT)
  return applyEdit(stopped, { field: 'TARGET', targetScaled: 439_612 }, CONTEXT)
}

describe('the defaults table — what a new form opens with', () => {
  it('guesses no entry at all', () => {
    const draft = initialDraft('LONG')
    expect(draft.entryScaled).toBeNull()
    expect(draft.stopScaled).toBeNull()
    expect(draft.targetScaled).toBeNull()
    expect(draft.volumeLotsHundredths).toBeNull()
  })

  it('defaults the risk to 1.00%, which is the whole point of the feature', () => {
    expect(initialDraft().riskPctBp).toBe(DEFAULT_RISK_PCT_BP)
    expect(DEFAULT_RISK_PCT_BP).toBe(100)
  })

  /**
   * **The first entry seeds nothing, either side** (PLAN-3, D-835, replacing §11's seed): a stop one price unit away
   * is a constant in price units (R3), and a 2R target is arithmetic on the stop. Nothing is sized without a stop.
   */
  it.each(['LONG', 'SHORT'] as const)('seeds no stop, no target and no volume from the first entry, %s', (direction) => {
    const draft = applyEdit(initialDraft(direction), { field: 'ENTRY', entryScaled: ENTRY }, CONTEXT)

    expect(draft).toMatchObject({ entryScaled: ENTRY, stopScaled: null, targetScaled: null, volumeLotsHundredths: null })
    expect(derive(draft, CONTEXT)).toMatchObject({ riskActualMinor: null, rrHundredths: null })
  })

  /**
   *   volume = 1% of $10,000 = $100 budget over a 1.00 stop
   *            floor(10,000 × 100 × 100 / (100 × 10,000)) = 100 hundredths = 1.00 lot
   *   risk   = 100 × 100 × 10,000 / 10,000 = $100.00 exactly
   */
  it('sizes once he types the stop, and the R:R once he types the target — every figure his', () => {
    expect(seeded()).toMatchObject({ stopScaled: 439_312, targetScaled: 439_612, volumeLotsHundredths: 100 })
    expect(derive(seeded(), CONTEXT)).toMatchObject({ riskActualMinor: 10_000, riskActualPctBp: 100, rrHundredths: 200, refusal: null })
  })
})

/**
 * **An unknown balance is not a balance of zero**, and the difference is not academic: a prop
 * account really can sit at zero, so the two cannot share a value. `MonthPage` used to pass
 * `?? 0` while the month view was still loading, which sized every position against an empty
 * account and then reported the result as *"even the smallest lot risks more than that"* — a
 * confident sentence about the stop being too wide, in answer to a request that had not landed.
 * `data-integrity-reviewer` found it.
 *
 * Exactly two things depend on the balance. Everything else must keep working.
 */
describe('an unknown balance', () => {
  const UNKNOWN: RiskContext = { instrument: XAUUSD, balanceMinor: null }

  it('produces no volume, because a percentage of an unknown number is not a budget', () => {
    const entered = applyEdit(initialDraft('LONG'), { field: 'ENTRY', entryScaled: ENTRY }, UNKNOWN)
    const draft = applyEdit(entered, { field: 'STOP', stopScaled: 439_312 }, UNKNOWN)

    expect(draft.stopScaled).toBe(439_312)
    expect(draft.volumeLotsHundredths).toBeNull()
  })

  /** And it must not be dressed up as a refusal, which is a claim about the stop. */
  it('is not reported as "this trade cannot be taken at this risk"', () => {
    const draft = applyEdit(initialDraft('LONG'), { field: 'ENTRY', entryScaled: ENTRY }, UNKNOWN)

    expect(derive(draft, UNKNOWN).refusal).toBeNull()
  })

  /**
   * The money at risk and the R:R need only the instrument, so a trade — where the volume is a
   * fact he types rather than something the app sizes — still reports everything but the
   * percentage.
   */
  it('still computes the money at risk and the R:R from a typed volume', () => {
    let draft = applyEdit(initialDraft('LONG'), { field: 'ENTRY', entryScaled: ENTRY }, UNKNOWN)
    draft = applyEdit(draft, { field: 'STOP', stopScaled: 438_941 }, UNKNOWN)
    draft = applyEdit(draft, { field: 'TARGET', targetScaled: 440_354 }, UNKNOWN) // 2 × 4.71 above, typed
    draft = applyEdit(draft, { field: 'VOLUME', volumeLotsHundredths: 2 }, UNKNOWN)

    const derived = derive(draft, UNKNOWN)
    expect(derived.riskActualMinor).toBe(942) // the verified fill: 4.71 x 0.02 x 100 = $9.42
    expect(derived.rrHundredths).toBe(200)
    expect(derived.riskActualPctBp).toBeNull()
  })

  /** A volume edit keeps the percentage it had rather than overwriting it with a wrong one. */
  it('leaves the recorded percentage alone when a volume is typed', () => {
    let draft = applyEdit(initialDraft('LONG'), { field: 'ENTRY', entryScaled: ENTRY }, UNKNOWN)
    draft = applyEdit(draft, { field: 'VOLUME', volumeLotsHundredths: 7 }, UNKNOWN)

    expect(draft.volumeLotsHundredths).toBe(7)
    expect(draft.riskPctBp).toBe(DEFAULT_RISK_PCT_BP)
  })

  /** A sum of money is its own budget, so sizing from it works with no balance at all. */
  it('still sizes from a risk stated in money', () => {
    let draft = applyEdit(initialDraft('LONG'), { field: 'ENTRY', entryScaled: ENTRY }, UNKNOWN)
    draft = applyEdit(draft, { field: 'STOP', stopScaled: 438_941 }, UNKNOWN)
    draft = applyEdit(draft, { field: 'RISK_MONEY', riskMinor: 9_891 }, UNKNOWN)

    expect(draft.volumeLotsHundredths).toBe(21)
  })
})

describe('§11 row 1 — editing entry', () => {
  /**
   * "stop and target keep their *distances* and move with it". Entry moves up 2.00; both follow, so
   * the stop is still 1.00 below and the R:R is still 2.00.
   */
  it('moves stop and target with it, keeping their distances', () => {
    const moved = applyEdit(seeded(), { field: 'ENTRY', entryScaled: 439_612 }, CONTEXT)

    expect(moved.stopScaled).toBe(439_512)
    expect(moved.targetScaled).toBe(439_812)
    expect(derive(moved, CONTEXT).rrHundredths).toBe(200)
  })

  /** It keeps whatever distances are really there, whoever set them. */
  it('keeps distances a person has already changed', () => {
    // Stop widened to 5.00 below entry, target left where he typed it.
    const widened = applyEdit(seeded(), { field: 'STOP', stopScaled: 438_912 }, CONTEXT)
    const moved = applyEdit(widened, { field: 'ENTRY', entryScaled: 439_512 }, CONTEXT)

    expect(moved.stopScaled).toBe(439_012) // still 5.00 below
    expect(moved.targetScaled).toBe(widened.targetScaled! + 100)
  })

  /**
   * "volume recomputes to hold the risk %". Entry up, stop following, so the distance is unchanged —
   * and so is the volume. The assertion that earns its keep is the next one.
   */
  it('recomputes the volume to hold the risk percentage', () => {
    const moved = applyEdit(seeded(), { field: 'ENTRY', entryScaled: 439_612 }, CONTEXT)
    expect(moved.volumeLotsHundredths).toBe(100)
    expect(derive(moved, CONTEXT).riskActualPctBp).toBe(100)
  })

  it('clears only the entry when the field is emptied mid-typing', () => {
    const cleared = applyEdit(seeded(), { field: 'ENTRY', entryScaled: null }, CONTEXT)

    expect(cleared.entryScaled).toBeNull()
    expect(cleared.stopScaled).toBe(439_312)
    expect(derive(cleared, CONTEXT)).toMatchObject({ riskActualMinor: null, rrHundredths: null })
  })
})

/**
 * **An entry from MetaTrader's quote moves only the entry** (WRAP-1 item 1, owner 2026-10-14). The stop and target
 * he put on the chart stay where he put them; the size follows the new entry–stop distance. Typing the entry by hand is
 * row 1 above, unchanged.
 */
describe('an entry placed from the quote', () => {
  /**
   * Stop typed first, then Ask pressed at 4394.62: the stop stays 4393.12, now 1.50 away.
   *   volume = floor($100 / (1.50 × $100 a lot)) = 0.66 lot
   */
  it('keeps a typed stop and target, and re-sizes from the new distance', () => {
    const before = seeded()
    const placed = placeEntryKeepingStop(before, 439_462, CONTEXT)

    expect(placed.entryScaled).toBe(439_462)
    expect(placed.stopScaled).toBe(before.stopScaled)
    expect(placed.targetScaled).toBe(before.targetScaled)
    expect(placed.volumeLotsHundredths).toBe(66)
  })

  /** Pressed first, stop typed after: the press seeds nothing (D-540), and the stop then sizes as row 2 says. */
  it('seeds nothing when no stop is there yet, and the stop typed after sizes it', () => {
    const placed = placeEntryKeepingStop(initialDraft('LONG'), ENTRY, CONTEXT)
    expect(placed).toMatchObject({ entryScaled: ENTRY, stopScaled: null, targetScaled: null, volumeLotsHundredths: null })

    const stopped = applyEdit(placed, { field: 'STOP', stopScaled: 439_312 }, CONTEXT)
    expect(stopped.volumeLotsHundredths).toBe(100)
    expect(stopped.targetScaled).toBeNull() // no target is offered from the stop (D-835)
  })

  it('gives no size when the quote lands on the wrong side of the stop', () => {
    const placed = placeEntryKeepingStop(seeded(), 439_300, CONTEXT)

    expect(placed.stopScaled).toBe(439_312)
    expect(placed.volumeLotsHundredths).toBeNull()
  })
})

describe('§11 row 2 — editing stop', () => {
  /**
   * "volume recomputes to hold the risk %" — and, since PLAN-3, nothing else: the target stays where it is (D-835).
   *
   * Stop widened to 4.71 below entry (the verified fill's distance):
   *   target = 4396.12, unchanged — R:R 2.00 / 4.71 = 0.42
   *   volume = floor(10,000 × 100 × 100 / (471 × 10,000)) = floor(21.23) = 21 hundredths
   *   risk   = 471 × 21 × 10,000 / 10,000 = $98.91 — the realised figure, not the $100 intended
   */
  it('re-derives the volume at the recorded risk, and never the target', () => {
    const widened = applyEdit(seeded(), { field: 'STOP', stopScaled: 438_941 }, CONTEXT)

    expect(widened.targetScaled).toBe(439_612)
    expect(widened.volumeLotsHundredths).toBe(21)
    expect(derive(widened, CONTEXT)).toMatchObject({
      riskActualMinor: 9_891,
      riskActualPctBp: 99,
      rrHundredths: 42,
    })
  })

  /**
   * **A target he chose is his, and the stop moving changes the R:R instead.**
   *
   * This is the half that matters. A plan card exists to record what he intended; an app that
   * silently rewrites a hand-chosen 3R target the moment he nudges the stop has destroyed the one
   * thing the card is for.
   *
   * Target parked at 4397.12 — 3.00 above entry, which is 3R against the typed 1.00 stop. Widening
   * the stop to 2.00 leaves the target exactly where he put it, and the R:R he is shown falls from
   * 3.00 to 3.00/2 = 1.50, which is the true reward-to-risk of the trade he has now described.
   */
  it('leaves a target he typed alone, and reports the R:R that results', () => {
    const at3R = applyEdit(seeded(), { field: 'TARGET', targetScaled: 439_712 }, CONTEXT)
    expect(derive(at3R, CONTEXT).rrHundredths).toBe(300)

    const afterStop = applyEdit(at3R, { field: 'STOP', stopScaled: 439_212 }, CONTEXT)

    expect(afterStop.targetScaled).toBe(439_712)
    expect(derive(afterStop, CONTEXT).rrHundredths).toBe(150)
    // The volume still tracks the risk percentage; the target is never the form's (D-835).
    expect(afterStop.volumeLotsHundredths).toBe(50)
  })

  /** Clearing the target is a decision too: a later stop edit never puts one back. */
  it('does not resurrect a target he deleted', () => {
    const cleared = applyEdit(seeded(), { field: 'TARGET', targetScaled: null }, CONTEXT)
    const afterStop = applyEdit(cleared, { field: 'STOP', stopScaled: 439_212 }, CONTEXT)

    expect(afterStop.targetScaled).toBeNull()
    expect(derive(afterStop, CONTEXT).rrHundredths).toBeNull()
  })

  /** A stop so wide that even 0.01 lot busts the budget leaves no volume, and says why (§5 rule 3). */
  it('produces no volume, with a reason, when even the minimum lot is too much', () => {
    const absurd = applyEdit(seeded(), { field: 'STOP', stopScaled: ENTRY - 20_000 }, CONTEXT)

    expect(absurd.volumeLotsHundredths).toBeNull()
    expect(derive(absurd, CONTEXT).refusal).toBe('BELOW_MIN_LOT')
  })

  it('produces no volume, with a reason, when the stop sits on the entry', () => {
    const flat = applyEdit(seeded(), { field: 'STOP', stopScaled: ENTRY }, CONTEXT)

    expect(flat.volumeLotsHundredths).toBeNull()
    expect(derive(flat, CONTEXT).refusal).toBe('NO_STOP_DISTANCE')
  })
})

describe('§11 row 3 — editing target', () => {
  /**
   * "nothing but R:R — the human is choosing a different reward."
   *
   * Nothing about the *position* changes — not the prices, not the volume, not the recorded risk.
   */
  it('changes the R:R and nothing else about the position', () => {
    const before = seeded()
    const after = applyEdit(before, { field: 'TARGET', targetScaled: 439_912 }, CONTEXT)

    expect(after).toEqual({ ...before, targetScaled: 439_912 })
    expect(derive(after, CONTEXT).rrHundredths).toBe(500)
    expect(derive(after, CONTEXT).riskActualMinor).toBe(derive(before, CONTEXT).riskActualMinor)
  })
})

describe('§11 row 4 — editing volume', () => {
  /**
   * "risk % and risk money — the human has taken manual control of size."
   *
   * 0.50 lot over a 1.00 stop risks 100 × 50 × 10,000 / 10,000 = $50.00, which is 0.50% of $10,000.
   */
  it('recomputes the risk percentage and money from the volume', () => {
    const manual = applyEdit(seeded(), { field: 'VOLUME', volumeLotsHundredths: 50 }, CONTEXT)

    expect(manual.riskPctBp).toBe(50)
    expect(derive(manual, CONTEXT)).toMatchObject({
      riskActualMinor: 5_000,
      riskActualPctBp: 50,
    })
  })

  it('leaves the prices untouched', () => {
    const manual = applyEdit(seeded(), { field: 'VOLUME', volumeLotsHundredths: 50 }, CONTEXT)

    expect(manual.entryScaled).toBe(ENTRY)
    expect(manual.stopScaled).toBe(439_312)
    expect(manual.targetScaled).toBe(439_612)
  })

  /**
   * **Why row 4 has to write `risk_pct_bp` and not merely display a different percentage.**
   *
   * Rows 1 and 2 recompute the volume to hold the recorded risk. If a manual volume left the recorded
   * risk at 1.00%, the very next entry or stop edit would quietly throw that manual size away. This
   * is the test that keeps the table self-consistent.
   */
  it('survives a later entry edit, rather than being snapped back to 1%', () => {
    const manual = applyEdit(seeded(), { field: 'VOLUME', volumeLotsHundredths: 50 }, CONTEXT)
    const moved = applyEdit(manual, { field: 'ENTRY', entryScaled: 439_612 }, CONTEXT)

    expect(moved.volumeLotsHundredths).toBe(50)
    expect(derive(moved, CONTEXT).riskActualPctBp).toBe(50)
  })
})

describe('§11 row 5 — editing the risk, either way round', () => {
  /** "volume recomputes; prices untouched." 2% of $10,000 over a 1.00 stop is 2.00 lot. */
  it('recomputes the volume from a risk percentage', () => {
    const doubled = applyEdit(seeded(), { field: 'RISK_PCT', riskPctBp: 200 }, CONTEXT)

    expect(doubled.volumeLotsHundredths).toBe(200)
    expect(doubled.riskInputMode).toBe('PERCENT')
    expect(derive(doubled, CONTEXT).riskActualMinor).toBe(20_000)
  })

  /** And from money: $250.00 over a 1.00 stop is 2.50 lot, and 250/10,000 is 2.50% = 250 bp. */
  it('recomputes the volume from a money amount', () => {
    const byMoney = applyEdit(seeded(), { field: 'RISK_MONEY', riskMinor: 25_000 }, CONTEXT)

    expect(byMoney.volumeLotsHundredths).toBe(250)
    expect(byMoney.riskPctBp).toBe(250)
    expect(byMoney.riskInputMode).toBe('MONEY')
    expect(derive(byMoney, CONTEXT).riskActualMinor).toBe(25_000)
  })

  it('leaves the prices untouched either way', () => {
    const before = seeded()
    for (const edit of [
      { field: 'RISK_PCT', riskPctBp: 200 },
      { field: 'RISK_MONEY', riskMinor: 25_000 },
    ] as const) {
      const after = applyEdit(before, edit, CONTEXT)
      expect(after.entryScaled).toBe(before.entryScaled)
      expect(after.stopScaled).toBe(before.stopScaled)
      expect(after.targetScaled).toBe(before.targetScaled)
    }
  })

  /**
   * The mode records which one he typed so that reopening the card shows it the way it was entered
   * (§11). It is display only — both figures are always computed.
   */
  it('records which of the two was typed, and both are always derived', () => {
    const byMoney = applyEdit(seeded(), { field: 'RISK_MONEY', riskMinor: 25_000 }, CONTEXT)
    const derived = derive(byMoney, CONTEXT)

    expect(byMoney.riskInputMode).toBe('MONEY')
    expect(derived.riskActualMinor).not.toBeNull()
    expect(derived.riskActualPctBp).not.toBeNull()
  })
})

describe('direction', () => {
  /**
   * Not a row of §11's table, so it does **not** mirror the prices — see `applyEdit`. Rewriting two
   * prices he typed because he corrected a dropdown is the form fighting him; a stop on the wrong
   * side is refused at the schema, where he can see it and fix it.
   */
  it('changes nothing but itself', () => {
    const before = seeded()
    const after = applyEdit(before, { field: 'DIRECTION', direction: 'SHORT' }, CONTEXT)

    expect(after).toEqual({ ...before, direction: 'SHORT' })
  })
})

describe('derive', () => {
  it('reports nothing, and refuses nothing, on an untouched form', () => {
    expect(derive(initialDraft(), CONTEXT)).toEqual({
      riskActualMinor: null,
      riskActualPctBp: null,
      rrHundredths: null,
      refusal: null,
    })
  })

  /**
   * The realised risk, never the intended one (§5 rule 2). Over a 4.71 stop the intended budget is
   * $100.00 and the floored volume really risks $98.91 — and $98.91 is what a person must be shown.
   */
  it('reports the realised risk after flooring, not the budget that was asked for', () => {
    const widened = applyEdit(seeded(), { field: 'STOP', stopScaled: 438_941 }, CONTEXT)
    const derived = derive(widened, CONTEXT)

    expect(derived.riskActualMinor).toBe(9_891)
    expect(derived.riskActualMinor).not.toBe(10_000)
  })
})

/**
 * CTX-1 (D-560): the calculator's weight joins the one floor. 1% of $10,000 over a 1.00 stop is
 * 10,000 × 100 × 100 / (100 × 10,000) = 100 hundredths = 1.00 lot; × 0.50 = 0.50; × 0.25 = 0.25.
 */
describe('a weighted size', () => {
  const weighted = (weightBp: number | null): RiskContext => ({ ...CONTEXT, weightBp })
  /** Entry 4394.12 and a stop he typed 1.00 below, under `context`. */
  const stopped = (context: RiskContext): RiskDraft =>
    applyEdit(applyEdit(initialDraft('LONG'), { field: 'ENTRY', entryScaled: ENTRY }, context), { field: 'STOP', stopScaled: 439_312 }, context)

  it.each([
    { w: 10_000, lots: 100 },
    { w: 5_000, lots: 50 },
    { w: 2_500, lots: 25 },
  ])('sizes 1% over a 1.00 stop at $lots hundredths when w is $w bp', ({ w, lots }) => {
    expect(stopped(weighted(w)).volumeLotsHundredths).toBe(lots)
  })

  it('weighs typed money as it weighs a percentage', () => {
    const draft = applyEdit(seeded(), { field: 'RISK_MONEY', riskMinor: 10_000 }, weighted(5_000))
    expect(draft.volumeLotsHundredths).toBe(50)
  })

  it('sizes nothing while the weight is not known — never a moment of an unweighted size', () => {
    expect(stopped(weighted(null)).volumeLotsHundredths).toBeNull()
  })

  /**
   * `data-integrity-reviewer` (CTX-1): a volume he types is his. Under w = 0.50, 1.00 lot over a 1.00 stop risks 1.00%,
   * so the base recorded is 2.00% — and the next price edit, which keeps the distance, sizes 2.00% × 0.50 = 1.00 lot
   * again, never 0.50.
   */
  it('keeps a volume he typed: the recorded base is its risk over w, so no edit weighs it twice', () => {
    const typed = applyEdit(seeded(), { field: 'VOLUME', volumeLotsHundredths: 100 }, weighted(5_000))
    expect(typed.riskPctBp).toBe(200)
    expect(applyEdit(typed, { field: 'ENTRY', entryScaled: ENTRY + 50 }, weighted(5_000)).volumeLotsHundredths).toBe(100)
  })

  it('says why there is no size when the weight takes it below the minimum lot', () => {
    // 0.01% of 10,000.00 is 1.00 over a 1.00 stop: 0.01 lot unweighted, 0.005 at w = 0.50 — below the minimum.
    const tiny = applyEdit(seeded(), { field: 'RISK_PCT', riskPctBp: 1 }, weighted(5_000))
    expect(tiny.volumeLotsHundredths).toBeNull()
    expect(derive(tiny, weighted(5_000)).refusal).toBe('BELOW_MIN_LOT')
    expect(derive(tiny, weighted(null)).refusal).toBeNull()
  })

  it('leaves a card form, which names no weight, at 1.00', () => {
    expect(stopped(CONTEXT).volumeLotsHundredths).toBe(100)
  })
})

describe('no percent asked, and the ceiling’s own money (SIZE-CEIL-1, D-1255)', () => {
  const none = { ...initialDraft('LONG', null), entryScaled: ENTRY, stopScaled: 439_312 }

  it('sizes nothing and refuses nothing while none is asked', () => {
    const moved = applyEdit(none, { field: 'STOP', stopScaled: 439_212 }, CONTEXT)
    expect(moved.volumeLotsHundredths).toBeNull()
    expect(derive(moved, CONTEXT).refusal).toBeNull()
  })

  it('keeps a size he typed before the prices, and says its percent once they are there', () => {
    const typed = applyEdit(initialDraft('LONG', null), { field: 'VOLUME', volumeLotsHundredths: 40 }, CONTEXT)
    const entered = applyEdit(typed, { field: 'ENTRY', entryScaled: ENTRY }, CONTEXT)
    expect(entered).toMatchObject({ volumeLotsHundredths: 40, riskPctBp: null })
    // 0.40 lot over 1.00 is 40.00 of 10,000.00 — said and saved, never held.
    const stopped = applyEdit(entered, { field: 'STOP', stopScaled: 439_312 }, CONTEXT)
    expect(stopped).toMatchObject({ volumeLotsHundredths: 40, riskPctBp: null })
    expect(recordedPctBp(stopped, derive(stopped, CONTEXT))).toBe(40)
  })

  // `data-integrity-reviewer`, 2026-12-27: the stop «4» of «4393.12» made the percent 175,765 bp, and the next keys sized 0.10 lot to 82.91.
  it('keeps his size through every key of a price, typed one at a time — at a quote beyond the stop too', () => {
    let draft = applyEdit(initialDraft('LONG', null), { field: 'VOLUME', volumeLotsHundredths: 10 }, CONTEXT)
    for (const [box, text] of [['entry', '4394.12'], ['stop', '4393.12']] as const) {
      for (let keys = 1; keys <= text.length; keys += 1) {
        draft = applyEdit(draft, editFor(box, text.slice(0, keys), XAUUSD.price_scale), CONTEXT)
        expect(draft, text.slice(0, keys)).toMatchObject({ volumeLotsHundredths: 10, riskPctBp: null })
      }
    }
    expect(recordedPctBp(draft, derive(draft, CONTEXT))).toBe(10)
    expect(placeEntryKeepingStop(draft, 439_000, CONTEXT)).toMatchObject({ volumeLotsHundredths: 10, riskPctBp: null })
  })

  it('holds the ceiling’s money as the prices move, and lets it go for a percent he types', () => {
    const at = { ...CONTEXT, budgetMinor: 5_050 } // 50.50, recorded as 0.50 %
    const draft = { ...initialDraft('LONG', 50), entryScaled: ENTRY }
    expect(applyEdit(draft, { field: 'STOP', stopScaled: 439_312 }, at).volumeLotsHundredths).toBe(50)
    expect(applyEdit(draft, { field: 'STOP', stopScaled: 439_362 }, at).volumeLotsHundredths).toBe(101)
    expect(applyEdit(draft, { field: 'STOP', stopScaled: 439_362 }, CONTEXT).volumeLotsHundredths).toBe(100)
  })
})

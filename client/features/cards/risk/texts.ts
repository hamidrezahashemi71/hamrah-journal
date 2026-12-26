import { riskBudgetMinor } from '../../../../shared/risk.ts'
import { formatMoneyOrEmpty, formatScaledOrEmpty, HUNDREDTHS_SCALE } from './format.ts'
import type { RiskContext, RiskDerived, RiskDraft } from './types.ts'
import type { RiskTexts } from './riskForm.ts'

/** The one part of a `RiskContext` the boxes' text needs. */
type Balance = Pick<RiskContext, 'balanceMinor'>

/**
 * What each box shows, given the draft. The inverse of the parsers in `format.ts`.
 *
 * Moved out of `useRiskDraft.ts` on 11d so the rule it holds is a unit test rather than something only
 * a browser can see (D-034). The recomputation's own text parsers stayed behind in the hook, because
 * the absence-as-zero guard sanctions two lines there by path (D-108).
 *
 * ## The boxes hold what he asked for. The read-out is the only place reality is reported. (11d, A4)
 *
 * The money box used to show the **realised** risk — what the floored volume really puts at stake. On
 * its own that is the right number to show, and `RiskReadout` shows it. In an *editable box* beside
 * `Risk %` it was a second statement of the same request that disagreed with the first: at 19,900 with
 * a 10.00 stop the two boxes read `1.00` and `190.00`, and 190 is 0.95% of 19,900. Identical styling,
 * both typeable, contradicting each other — the owner's browser pass found it.
 *
 * So `riskMoney` is now **the request in money**: the recorded percentage of the balance, which is
 * exactly what the card stores (`risk_pct_bp`, over `balance_at_plan_minor`). The read-out reports
 * what the size came to. Two places, two meanings, and neither box rewrites itself to a number he did
 * not ask for.
 *
 * Empty while the balance is unknown: a percentage of an unknown number is not an amount (D-102).
 * **Only the balance is read**, so a form with a balance and no instrument still shows the request in
 * money (D-305) — a whole `RiskContext` fits, and so does `{ balanceMinor }` alone.
 *
 * **The prices are empty while the scale is unknown** (D-305), for the same reason: `439412` is not a
 * price until something says what it is scaled by, and before day 22 that something was a guessed `100`.
 */
export function textsFor(draft: RiskDraft, scale: number | null, balance: Balance | null): RiskTexts {
  const balanceMinor = balance?.balanceMinor ?? null
  const price = (scaled: number | null): string => (scale === null ? '' : formatScaledOrEmpty(scaled, scale))

  return {
    entry: price(draft.entryScaled),
    stop: price(draft.stopScaled),
    target: price(draft.targetScaled),
    volume: formatScaledOrEmpty(draft.volumeLotsHundredths, HUNDREDTHS_SCALE),
    ...riskTextsOf(draft.riskPctBp, { balanceMinor }),
  }
}

/** The request, said twice: the percent, and that percent of the balance. */
export function riskTextsOf(riskPctBp: number | null, { balanceMinor }: Balance): Pick<RiskTexts, 'riskPct' | 'riskMoney'> {
  return {
    riskPct: formatScaledOrEmpty(riskPctBp, HUNDREDTHS_SCALE),
    riskMoney: formatMoneyOrEmpty(balanceMinor === null || riskPctBp === null ? null : riskBudgetMinor(riskPctBp, balanceMinor)),
  }
}

/**
 * **The percent the card records — and the box shows** (D-1255): the one asked for; with none asked, what the lots he typed
 * really risk, once the prices and the balance say it. One function for the screen and the save, so they cannot disagree.
 */
export function recordedPctBp(draft: Pick<RiskDraft, 'riskPctBp'>, derived: Pick<RiskDerived, 'riskActualPctBp'> | null | undefined): number | null {
  return draft.riskPctBp ?? derived?.riskActualPctBp ?? null
}

/**
 * **What the boxes show after one edit — a box is written again only when its own value moved** (UX-12 item 2, D-1092;
 * DS §9 P7: a box he is typing in is never rewritten).
 *
 * The edited box keeps his text, as before. Every OTHER box used to be re-derived from the new draft, whatever moved —
 * and the plan form's 1R target is itself an edit (`useOneRTarget` writes the target box after each keystroke in the
 * stop): so the stop he was typing in was rewritten to the symbol's decimals under his caret — `3611.3` to `3611.30`,
 * the caret thrown to the end; `3` to `3.00`; and a padded text plus his next key read as no price, which the next 1R step
 * then blanked. Now a box whose value the edit did not move keeps exactly what it shows; one whose value moved (the
 * volume a new stop re-sizes, the prices an entry carries along) shows the new value. The Risk amount box is the
 * request in money, so it moves with the percentage.
 */
export function textsAfterEdit({ shown, before, after, field, text, scale, balance }: {
  /** What the boxes show now (`shownTextsOf`). */
  readonly shown: RiskTexts
  readonly before: RiskDraft
  readonly after: RiskDraft
  /** The box he edited, and what it now holds. */
  readonly field: keyof RiskTexts
  readonly text: string
  readonly scale: number | null
  readonly balance: Balance | null
}): RiskTexts {
  const derived = textsFor(after, scale, balance)
  const moved: Readonly<Record<keyof RiskTexts, boolean>> = {
    entry: before.entryScaled !== after.entryScaled,
    stop: before.stopScaled !== after.stopScaled,
    target: before.targetScaled !== after.targetScaled,
    volume: before.volumeLotsHundredths !== after.volumeLotsHundredths,
    riskPct: before.riskPctBp !== after.riskPctBp,
    riskMoney: before.riskPctBp !== after.riskPctBp,
  }
  const box = (name: keyof RiskTexts): string => (name === field ? text : moved[name] ? derived[name] : shown[name])
  return {
    entry: box('entry'), stop: box('stop'), target: box('target'), volume: box('volume'), riskPct: box('riskPct'), riskMoney: box('riskMoney'),
  }
}

/**
 * **Whose text each box shows** — an explicit variant rather than two booleans that could disagree.
 *
 * - `NONE` — nothing typed or restored yet: every box is the draft, at this render's scale.
 * - `RISK` — he has typed in a risk or size box, or restored a draft whose prices still await a scale:
 *   those boxes are his text, the **prices are still the draft's**.
 * - `ALL` — he has typed a price, or a restore was parsed at a known scale: every box is his text.
 *
 * `RISK` exists because of `data-integrity-reviewer`, day 22: one flag for all six boxes meant a Risk %
 * typed before the instruments arrived captured the price boxes as blank, while the draft still held the
 * card's prices — the screen showing none and the save writing them (D-305).
 */
export type TextOwnership = 'NONE' | 'RISK' | 'ALL'

/**
 * **What the boxes show this render** — `useRiskDraft`'s rule, here so it is a unit test (D-034).
 *
 * Until he owns a box it is the draft, formatted at **this** render's scale — which is what makes a saved
 * card opened before the instruments table arrived show its prices once the table lands (D-305). The Risk
 * amount box is re-derived unless he is typing in it.
 */
export function shownTextsOf({
  texts,
  owned,
  moneyTyped,
  draft,
  scale,
  context,
}: {
  texts: RiskTexts
  owned: TextOwnership
  moneyTyped: boolean
  draft: RiskDraft
  scale: number | null
  context: Balance | null
}): RiskTexts {
  const derived = textsFor(draft, scale, context)
  if (owned === 'NONE') return derived
  const his = moneyTyped ? texts : { ...texts, riskMoney: derived.riskMoney }
  return owned === 'ALL' ? his : { ...his, entry: derived.entry, stop: derived.stop, target: derived.target }
}

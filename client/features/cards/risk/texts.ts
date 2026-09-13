import { riskBudgetMinor } from '../../../../shared/risk.ts'
import { formatMoneyOrEmpty, formatScaledOrEmpty, HUNDREDTHS_SCALE } from './format.ts'
import type { RiskContext, RiskDraft } from './types.ts'
import type { RiskTexts } from './useRiskDraft.ts'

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
 */
export function textsFor(draft: RiskDraft, scale: number, context: RiskContext | null): RiskTexts {
  const balanceMinor = context?.balanceMinor ?? null

  return {
    entry: formatScaledOrEmpty(draft.entryScaled, scale),
    stop: formatScaledOrEmpty(draft.stopScaled, scale),
    target: formatScaledOrEmpty(draft.targetScaled, scale),
    volume: formatScaledOrEmpty(draft.volumeLotsHundredths, HUNDREDTHS_SCALE),
    riskPct: formatScaledOrEmpty(draft.riskPctBp, HUNDREDTHS_SCALE),
    riskMoney: formatMoneyOrEmpty(balanceMinor === null ? null : riskBudgetMinor(draft.riskPctBp, balanceMinor)),
  }
}

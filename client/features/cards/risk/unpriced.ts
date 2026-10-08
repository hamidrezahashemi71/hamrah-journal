import { riskPctBpOf } from '../../../../shared/risk.ts'
import type { RiskDraft, RiskEdit } from './types.ts'

/**
 * **An edit with no instrument to price it against** — day 22, found by `display-vs-record.spec.ts`.
 *
 * With two instruments and no symbol picked there is no `RiskContext`, so `applyEdit` cannot run (D-305).
 * The first cut of that change kept only the box's *text* on this path, and the case *"a direction and a
 * risk, no prices yet"* caught it at once: the screen showed `Risk % 2.00` and the row saved 1.00% — the
 * seed, a number he never typed. D-101's class exactly, made reachable because before day 22 there was
 * always a default instrument and this path was never taken.
 *
 * So the edits that need no scale still reach the draft, and nothing is sized: with the prices inert there
 * is no distance for a size or a risk to be measured over, so §11's "volume recomputes" has nothing to do.
 *
 * - `RISK_PCT` — the percentage he typed, in percent mode.
 * - `RISK_MONEY` — a percentage of the balance when one is known, exactly as `applyEdit` records it;
 *   otherwise only the mode, because a sum with nothing to be a percentage *of* is not one.
 * - `VOLUME` — the size he typed. Its percentage cannot be worked out without prices, so it is left.
 * - Prices and direction are not this function's: the price boxes are disabled with no symbol, and a
 *   direction needs no scale (`setDirection` writes it directly).
 */
export function applyUnpriced(draft: RiskDraft, edit: RiskEdit, balanceMinor: number | null): RiskDraft {
  switch (edit.field) {
    case 'RISK_PCT':
      return { ...draft, riskPctBp: edit.riskPctBp, riskInputMode: 'PERCENT' }
    case 'RISK_MONEY':
      return {
        ...draft,
        riskPctBp: balanceMinor === null ? draft.riskPctBp : riskPctBpOf(edit.riskMinor, balanceMinor),
        riskInputMode: 'MONEY',
      }
    case 'VOLUME':
      return { ...draft, volumeLotsHundredths: edit.volumeLotsHundredths }
    case 'DIRECTION':
    case 'ENTRY':
    case 'STOP':
    case 'TARGET':
      return draft
  }
}

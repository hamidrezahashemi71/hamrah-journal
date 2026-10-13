import { HUNDREDTHS_SCALE, parsePositiveScaled, parseRiskMoneyMinor, parseRiskPctBp } from './format.ts'
import type { RiskEdit } from './types.ts'
import type { RiskFieldName } from './useRiskDraft.ts'

/**
 * One box's text, as the edit `applyEdit` understands. With no scale a price is no number at all (D-305).
 *
 * Moved out of `useRiskDraft.ts` as it was (D-540), when that hook needed room for `placeEntry`.
 */
export function editFor(field: RiskFieldName, text: string, scale: number | null): RiskEdit {
  const price = (): number | null => (scale === null ? null : parsePositiveScaled(text, scale, 'price'))
  switch (field) {
    case 'entry':
      return { field: 'ENTRY', entryScaled: price() }
    case 'stop':
      return { field: 'STOP', stopScaled: price() }
    case 'target':
      return { field: 'TARGET', targetScaled: price() }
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

import { riskBudgetMinor } from '../../../shared/risk.ts'
import type { CapUse } from '../../../shared/schemas/stats-layout.ts'
import type { DayReading } from './equity.ts'

const BASIS_POINTS = 10_000

/** How a day is judged against a cap: the limit as Settings stand, and the day's base. */
interface Judged {
  readonly limitBp: number | null
  readonly baseMinor: (reading: DayReading) => number | null
}

/** R30's and R31's limits as Settings stand at the read — every day row holds the same (D-895); none with no row at all. */
export interface CapLimits {
  readonly daily_bp: number | null
  readonly total_bp: number | null
  /** R31 trails the closed-balance peak (`r31_mode` trailing). */
  readonly total_trailing: boolean
}

/**
 * **One drawdown against its cap, over the range** (STATS-1C B1, D-987) — from the curve's own readings only
 * (`dayReadings`; `caps.test.ts` holds this file to that import), so the bar and the chart's floor line read one number.
 * A day is measured when its base is a positive amount (as `floorOf` judges it, D-903 m1) and its lowest equity is
 * known: used = base − that low (never below 0), the cap = `riskBudgetMinor` of the base, their share in basis points.
 * The range's worst measured day is the bar — the earliest of equals; the days that could not be measured are counted,
 * never read as 0. Not today's figure, and nothing in-session: the range's.
 */
function capUseOf(readings: readonly DayReading[], judged: Judged): CapUse {
  const limit_bp = judged.limitBp
  if (limit_bp === null) return { state: 'off' }
  const measured = readings.flatMap((reading) => {
    const base = judged.baseMinor(reading)
    if (base === null || base <= 0 || reading.low_minor === null) return []
    const cap_minor = riskBudgetMinor(limit_bp, base)
    if (cap_minor <= 0) return []
    const used_minor = Math.max(0, base - reading.low_minor)
    // Floored, not rounded (data-integrity-reviewer m3): 10 000 bp is the cap reached, never a day just under it.
    const scaled = used_minor * BASIS_POINTS
    if (!Number.isSafeInteger(scaled)) throw new Error(`a drawdown of ${String(used_minor)} is past exact arithmetic`)
    return [{ day: reading.row.journal_day, used_minor, cap_minor, used_bp: Math.floor(scaled / cap_minor), bound: reading.bound }]
  })
  const unmeasured_n = readings.length - measured.length
  const worst = measured.reduce<(typeof measured)[number] | null>((found, one) => (found === null || one.used_bp > found.used_bp ? one : found), null)
  if (worst === null) return { state: 'unmeasured', limit_bp, unmeasured_n }
  return { state: 'measured', limit_bp, ...worst, measured_n: measured.length, unmeasured_n }
}

/**
 * R30's (the day's start basis) and R31's (the initial balance) — each against its own cap. **R31 trailing is not
 * measured** (data-integrity-reviewer S1, twice): MetaTrader trails the peak deal by deal (`closedHistory`), the journal
 * keeps it by day, and a high reached and given back inside a day — or a part-close, whose moment the datasets do not
 * hold — leaves every later day's figure too low, in the dangerous direction. The bar says so in words; the live strip
 * shows the trail as MetaTrader reads it.
 */
export function capsOf(readings: readonly DayReading[], limits: CapLimits): { daily: CapUse; total: CapUse } {
  return {
    daily: capUseOf(readings, { limitBp: limits.daily_bp, baseMinor: (reading) => reading.r30_base_minor }),
    total: limits.total_trailing && limits.total_bp !== null
      ? { state: 'trailing', limit_bp: limits.total_bp }
      : capUseOf(readings, { limitBp: limits.total_bp, baseMinor: (reading) => reading.r31_base_minor }),
  }
}

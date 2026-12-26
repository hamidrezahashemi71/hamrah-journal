import type { Ceiling } from '../../../shared/live-guard/ceiling.ts'
import type { GuardStatus } from '../../../shared/live-guard/status.ts'
import { riskForVolumeMinor, type InstrumentSpec } from '../../../shared/risk.ts'
import { todaysStatus, type DayGuard } from './dayGuard.tsx'

/**
 * **The ceiling of a new plan, as the page reads it** (SIZE-CEIL-1, D-1255) — the guard's own figure for one symbol, or why
 * there is none to show. Pure; nothing here sizes, refuses or saves.
 *
 * `NOT_TODAY` a past day's page, or no day; `NOT_READ` the guard's first answer is still on its way; `NOT_WATCHING` it is not
 * reading this account now; `ABSENT` it is, and its status names no ceiling for the symbol (an older server, a failed read).
 */
export type CeilingRead =
  | { readonly said: true; readonly ceiling: Ceiling; readonly losses: number }
  | { readonly said: false; readonly why: 'NOT_TODAY' | 'NOT_READ' | 'NOT_WATCHING' | 'ABSENT' }

export function ceilingRead(status: GuardStatus | null, accountId: string, symbol: string): CeilingRead {
  if (status === null) return { said: false, why: 'NOT_READ' }
  if (status.state !== 'watching' || status.account_id !== accountId) return { said: false, why: 'NOT_WATCHING' }
  const ceiling = status.ceilings?.symbols.find((one) => one.symbol === symbol)
  return status.ceilings === undefined || ceiling === undefined ? { said: false, why: 'ABSENT' } : { said: true, ceiling, losses: status.ceilings.day_losses.length }
}

/** The same from the day's one read of the guard: said on today's page alone. */
export function todaysCeiling(guard: DayGuard | null, accountId: string, symbol: string): CeilingRead {
  return guard === null || !guard.live ? { said: false, why: 'NOT_TODAY' } : ceilingRead(todaysStatus(guard), accountId, symbol)
}

/**
 * **A size the app worked out itself never opens a plan above the ceiling** (D-1256): «پنل»'s lots, weighted by the grade, and
 * the next add's. Above it, or with no new plan, null — the form opens at the ceiling, or empty. Below it the lots stay: the
 * ceiling raises nothing. A size he typed (the calculator's) never comes here.
 */
export function lotsUnderCeiling(read: CeilingRead, lots: number | null, plan: {
  readonly instrument: InstrumentSpec | null
  readonly entryScaled: number | null
  readonly stopScaled: number | null
}): number | null {
  if (lots === null || !read.said) return lots
  const { state, money_minor } = read.ceiling
  if (state === 'NO_PLAN') return null
  if (state !== 'SIZED' || money_minor === null || plan.instrument === null || plan.entryScaled === null || plan.stopScaled === null) return lots
  const risk = riskForVolumeMinor({ instrument: plan.instrument, entryScaled: plan.entryScaled, stopScaled: plan.stopScaled, volumeLotsHundredths: lots })
  return risk > money_minor ? null : lots
}

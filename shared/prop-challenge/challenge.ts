import { floatingTenths, tenthsOfPercentUp } from '../live-guard/prop.ts'
import type { PropPhase } from '../schemas/guard-settings.ts'

/**
 * **The prop challenge's progress, as the account header says it** (PROP-2, D-677): «مرحلهٔ 1 · هدف 10 % · رسیده 3.2 %
 * · روزهای معاملاتی 4 از 5 · افت کل 0.4 % از 12 %». Pure; every figure is derived on each read and stored nowhere.
 *
 *   reached     = (balance − initial) / initial          the journal's derived balance (rule 2), signed
 *   trading day = a broker day with at least one closed position (DAY-REVIEW-1's day) — a day of open ones only is not
 *   total       = (initial − balance) / initial          static, of the closed balance: the header's figure works for an
 *                                                        archived account the guard no longer reads (owner's answer,
 *                                                        2026-10-21). The live strip's R31 is the equity's.
 *
 * **Rounded against him**: a gain down, a loss and a drawdown up (`floatingTenths`, `tenthsOfPercentUp`).
 *
 * **Breached** is R30's or R31's first `breach` row, or the static figure at its limit — the simulation rule
 * (RESET_ROADMAP §2): the header says so until he archives the account. It warns; nothing is blocked.
 */
export interface ChallengeInput {
  readonly phase: PropPhase
  readonly target_bp: number | null
  readonly min_days: number | null
  readonly total_dd_bp: number | null
  readonly initial_minor: number
  readonly balance_minor: number
  /** The broker days with a closed position, each once. */
  readonly trading_days: readonly string[]
  /** The guard's first breach on this account, if it has written one. */
  readonly breach: Breach | null
  readonly archived: boolean
}

export interface Breach {
  readonly rule: 'R30' | 'R31'
  /** Null when the journal's own static figure is the breach, not a row of the guard's. */
  readonly broker_day: string | null
}

export interface Challenge {
  readonly phase: PropPhase
  readonly target_bp: number | null
  /** Tenths of a percent of the initial balance, signed; null when the initial balance is no positive amount. */
  readonly reached_tenths: number | null
  readonly trading_days: number
  readonly min_days: number | null
  /** Null when R31 is off. */
  readonly total_dd: { readonly limit_bp: number; readonly used_tenths: number | null } | null
  /** Null while unbreached — and always on an archived account: the banner stays until he archives it. */
  readonly breached: Breach | null
}

export function challengeOf(input: ChallengeInput): Challenge {
  const { initial_minor: initial, balance_minor: balance } = input
  const used = Math.max(0, initial - balance)
  const total_dd = input.total_dd_bp === null ? null : { limit_bp: input.total_dd_bp, used_tenths: tenthsOfPercentUp(used, initial) }
  // Integers only: the static drawdown at its limit is `used × 10,000 ≥ limit_bp × initial`.
  const staticBreach = input.total_dd_bp !== null && initial > 0 && used > 0 && used * 10_000 >= input.total_dd_bp * initial
  const breach = input.breach ?? (staticBreach ? { rule: 'R31' as const, broker_day: null } : null)
  return {
    phase: input.phase,
    target_bp: input.target_bp,
    reached_tenths: floatingTenths(balance - initial, initial),
    trading_days: new Set(input.trading_days).size,
    min_days: input.min_days,
    total_dd,
    breached: input.archived ? null : breach,
  }
}

import type { PrepLabel, TradablePrepKind } from '../schemas/prep.ts'
import type { ProposalLabel } from '../schemas/signal.ts'
import type { CrossCheck, PrepSide, TrendOf } from './rules.ts'

/**
 * **The prep card as the day read carries it** (PREP-1, D-940) — under the card «پرپ خودکار 09:30», keyed by its id:
 * the indicator's reading, SIG-A's row of record beside it and the cross-check, the four levels a plan may be built on
 * with the side each would take (R2), and his «تأیید پرپ» — the day's routine row's since SMB7-C (0062, S2). Derived on
 * every read.
 */
export interface PrepLevelView {
  readonly kind: TradablePrepKind
  readonly price_scaled: number
  readonly touches_48h: number
  readonly side: PrepSide
}

export interface PrepCardView {
  readonly run_id: string
  readonly symbol: string
  readonly broker_day: string
  readonly price_scale: number
  readonly label: PrepLabel
  readonly ratio_bp: number
  readonly move_atr_hundredths: number
  /** SIG-A's 09:30 row of the same day and symbol — null until it has one. */
  readonly record: { readonly label: ProposalLabel; readonly ratio_bp: number | null; readonly move_atr_hundredths: number | null } | null
  readonly cross: CrossCheck
  readonly trend: TrendOf
  readonly levels: readonly PrepLevelView[]
  /** His «تأیید پرپ» — `day_routines.prep_confirmed_at` of the run's day; null until he presses it. */
  readonly confirmed_at: string | null
}

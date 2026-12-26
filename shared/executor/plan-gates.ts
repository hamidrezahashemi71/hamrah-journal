import { lotGridOf } from './parts-gate.ts'
import { planRisk, s1, s2, s3, s4, s5, s6, type GateRow, type PlanRisk, type SendFacts } from './send-gates.ts'
import { NOT_ASKED } from './waiting.ts'

/**
 * **S1–S6 while the plan is being written** (PLAN-2 item 3, D-765): the send dialog's own rows, from the same row
 * functions, at the plan's moment (`GateMoment`). The form shows them live under «ریسک و حجم»; the dialog still
 * judges all ten at the press.
 *
 * What only the press can know is not in the facts at all — a live order (S7), the EA's heartbeat (S8), the switch
 * and the token (S9) — so the type says the form never sees them, and a row cannot be computed from an absent one.
 *
 * **A ✖ here warns and nothing else** (D-769): an incomplete plan may be saved on purpose, so nothing that saves
 * reads these rows.
 * No snapshot of MetaTrader is read on every edit either: the form's facts carry no `pendings`, and S4/S5 count positions only
 * (RISK-FRAME-1 session 2, D-1209).
 */
export type PlanGateFacts = Omit<SendFacts, 'live' | 'heartbeat' | 'login' | 'switchOn' | 'tokenSet' | 'pendings'>

export interface PlanGateAnswer {
  readonly rows: readonly GateRow[]
  /** The plan's risk with its exit cost, as `sendGates` gives it. */
  readonly risk_minor: number | null
  /**
   * **The number that fixes S3** (D-770): under a ✖ `risk-above`, the largest size on the lot step whose risk — exit
   * cost included, by the row's own rule — is within the row's cap; under a ✖ `risk-above-symbol`, the same to the stop
   * (RISK-FRAME-1, D-1207); null when the row is neither, or no size is.
   */
  readonly lots_at_cap_hundredths: number | null
  /**
   * **The setup lock** (SURVIVE-1 §3, D-781): the plan's setup is off the account's list — a row of its own beside
   * S1–S6, never one of them, so it can never make a plan unsendable (C7): it warns, and nothing reads it to refuse.
   */
  readonly setup_outside: boolean
  /**
   * **S4 or S5 counted positions only** (RISK-FRAME-1 session 2, D-1209; FARSI §178 row 17): the plan's symbol has a day cap, or
   * the firm's open-risk limit is set — the send also counts MetaTrader's orders waiting, which the form never reads. The form
   * says so once under its rows, so a ✓ here and a ✖ in the dialog are never a puzzle.
   */
  readonly positions_only: boolean
}

export function planGates(facts: PlanGateFacts, setupOutside = false): PlanGateAnswer {
  // The send-moment fields, as the row functions take one shape: none of S1–S6 reads them.
  const full: SendFacts = { ...facts, live: [], heartbeat: null, login: null, switchOn: false, tokenSet: false, pendings: NOT_ASKED }
  const risk = planRisk(full)
  const known = risk === null || risk === 'unpriced' ? null : risk.full_minor
  const rows = [s1(full.plan, full.today, 'plan', lotGridOf(full)), s2(full.plan, full.accountRrMinHundredths), s3(full, risk), s4(full, known, 'plan'), s5(full, known, 'plan'), s6(full, 'plan')]
  const s3row = rows[2]
  return {
    rows,
    risk_minor: known,
    lots_at_cap_hundredths: s3row?.reason.key === 'risk-above' ? lotsAtCap(full, s3row.reason.cap_minor, (one) => one.full_minor)
      : s3row?.reason.key === 'risk-above-symbol' ? lotsAtCap(full, s3row.reason.cap_minor, (one) => one.distance_minor) : null,
    setup_outside: setupOutside,
    positions_only: countsPositionsOnly(full),
  }
}

/** A clause that the send widens to the orders waiting: the plan's symbol's day cap, or the firm's open-risk limit. */
function countsPositionsOnly({ judged, plan }: SendFacts): boolean {
  if (judged === null) return false
  const capped = plan.symbol !== null && (judged.facts.instruments.get(plan.symbol)?.day_loss_max_bp ?? null) !== null
  return capped || judged.facts.settings.prop_open_risk_max_bp !== null
}

/** Down the lot step — counted from zero, as the size and the ceiling count it (`sizeForRisk`; SIZE-CEIL-1) — from the plan's own size, to the first whose risk, as `measure` reads it, is within the cap — never below the minimum lot. */
function lotsAtCap(facts: SendFacts, capMinor: number, measure: (risk: PlanRisk) => number): number | null {
  const { plan, judged } = facts
  const instrument = plan.symbol === null ? undefined : judged?.facts.instruments.get(plan.symbol)
  if (instrument === undefined || plan.volume_lots_hundredths === null || instrument.lot_step <= 0) return null
  const top = Math.floor(plan.volume_lots_hundredths / instrument.lot_step) * instrument.lot_step
  for (let lots = top; lots >= instrument.min_lot; lots -= instrument.lot_step) {
    const risk = planRisk({ ...facts, plan: { ...plan, volume_lots_hundredths: lots } })
    if (risk === null || risk === 'unpriced') return null
    if (measure(risk) <= capMinor) return lots
  }
  return null
}

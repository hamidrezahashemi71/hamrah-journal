import { z } from 'zod'

/**
 * **His risk frame for one symbol** (RISK-FRAME-1, migration 0094, D-1207) — two numbers he types on Settings → «حساب» →
 * «ریسک هر نماد», in basis points of the broker day's start balance, the unit of the account's own limits (`100` is 1.00 %).
 *
 *     risk_per_trade_bp  the most one trade on this symbol may risk to its stop — judged with the account's own limit,
 *                        by the smaller of the two (`effectiveRiskBp`)
 *     day_loss_max_bp    the most the symbol may lose in a broker day, realized (R33)
 *
 * `null` is "none from this symbol", never zero: the account's own rules apply. The range is the account's (1 to 10,000, D-205),
 * and a trade never risks more than the symbol may lose in a day — the table's `instrument_trade_risk_within_day_cap`, said here
 * so a frame is refused before anything is written. Nobody seeds one (C14): every row reads `null` until he types.
 */
export const RiskFrameBpSchema = z.int().min(1).max(10_000)

/** The two numbers, as any row that carries them has them. */
export interface FrameFigures {
  readonly risk_per_trade_bp: number | null
  readonly day_loss_max_bp: number | null
}

/** A trade's risk is within the day's cap — or one of the two is not set, which holds nothing against the other. */
export function frameWithinCap(frame: FrameFigures): boolean {
  return frame.risk_per_trade_bp === null || frame.day_loss_max_bp === null || frame.risk_per_trade_bp <= frame.day_loss_max_bp
}

/**
 * The per-trade limit on a symbol in basis points: the smaller of its own and the account's; null when neither is set. The
 * account's limit stays the ceiling - a symbol's figure only ever narrows it. The guard (R4, S3, R11, «پنل») and the forms
 * (their default, their warning) read this one function.
 */
export function effectiveRiskBp(symbolBp: number | null, accountBp: number | null): number | null {
  if (symbolBp === null) return accountBp
  if (accountBp === null) return symbolBp
  return Math.min(symbolBp, accountBp)
}

export const FRAME_WITHIN_CAP_MESSAGE = 'a trade on this symbol risks no more than the symbol may lose in a day'

/** What the settings block sends for one symbol (`PUT …/instruments/:symbol/risk-frame`): both, every time, each `null` or a number. */
export const RiskFrameSchema = z
  .strictObject({
    risk_per_trade_bp: RiskFrameBpSchema.nullable(),
    day_loss_max_bp: RiskFrameBpSchema.nullable(),
  })
  .refine(frameWithinCap, { message: FRAME_WITHIN_CAP_MESSAGE, path: ['risk_per_trade_bp'] })

export type RiskFrame = z.infer<typeof RiskFrameSchema>

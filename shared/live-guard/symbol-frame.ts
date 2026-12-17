import type { InstrumentSpec } from '../risk.ts'
import type { FrameFigures } from '../schemas/risk-frame.ts'

/**
 * **His risk frame per symbol, read** (RISK-FRAME-1, D-1207; the plan's §2.1) — pure. Two numbers on an instrument row
 * (0094), each basis points of the day-start balance, null for "none from this symbol": the most one trade on it may risk
 * to its stop, and the most it may lose in a broker day. Nobody seeds them (C14): until he types one, every reader here
 * answers what it answered before the frame existed.
 *
 * **The account's limit stays the ceiling.** A symbol's own figure only ever narrows it: the per-trade limit on a symbol is
 * the smaller of its own and the account's, a null side dropping out, both null off. Halved under R8 where the budget's
 * formulas make it money, as the account's always was. The day cap is the symbol's alone, never halved (R1's is not).
 */

/** An instrument as the guard reads it: what prices it, and his frame for it. */
export type GuardInstrument = InstrumentSpec & FrameFigures

/** The per-trade limit on a symbol in basis points: the smaller of its own and the account's; null when neither is set. */
export function effectiveRiskBp(symbolBp: number | null, accountBp: number | null): number | null {
  if (symbolBp === null) return accountBp
  if (accountBp === null) return symbolBp
  return Math.min(symbolBp, accountBp)
}

/** The symbol's own per-trade figure on this account — null when he typed none, or the journal has no instrument for it. */
export function symbolRiskBp(instruments: ReadonlyMap<string, FrameFigures>, symbol: string | null): number | null {
  return symbol === null ? null : instruments.get(symbol)?.risk_per_trade_bp ?? null
}

/** Whether any symbol of the account has a per-trade figure of its own — R4 is off only when none has and the account has none. */
export function anyRiskFrame(instruments: ReadonlyMap<string, FrameFigures>): boolean {
  return [...instruments.values()].some((instrument) => instrument.risk_per_trade_bp !== null)
}

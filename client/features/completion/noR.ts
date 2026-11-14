import { parseMoneyToMinor } from '../../../shared/money.ts'
import { rHundredths } from '../../../shared/trade-outcome.ts'
import { TYPED_RISK_UNDO_MS } from '../../../shared/typed-risk.ts'

/**
 * **A risk typed afterwards, as the box reads it** (PLAYS-1C, D-1002) — pure. His PLAYS-1B Q3: the box previews the R
 * while he types. The amount is read digit by digit (`parseMoneyToMinor`: a third decimal or a sign is no amount, never
 * rounded for him), and the R is `r`'s own rounding over the trade's net — the export's `r_typed`, to the hundredth, never
 * a float. Nothing is sent but an amount above 0.
 */
export type RiskPreview =
  | { readonly status: 'empty' }
  | { readonly status: 'invalid' }
  | { readonly status: 'r'; readonly risk_minor: number; readonly r_hundredths: number }

export function previewOf(text: string, netMinor: number): RiskPreview {
  if (text.trim() === '') return { status: 'empty' }
  let risk: number
  try {
    risk = parseMoneyToMinor(text)
  } catch {
    return { status: 'invalid' }
  }
  // An amount past what an integer holds exactly is no amount (reviewer pass 2, note 2) — the server refuses it too.
  const r = Number.isSafeInteger(risk) && risk > 0 ? rHundredths(netMinor, risk) : null
  return r === null ? { status: 'invalid' } : { status: 'r', risk_minor: risk, r_hundredths: r }
}

/** The strip's window: the server's own (`TYPED_RISK_UNDO_MS`), which takes the undo 5 s longer still. */
export const stripEndsAt = (pressedAt: number): number => pressedAt + TYPED_RISK_UNDO_MS

/** Whole seconds left on the strip — never below 0. */
export const secondsLeftOf = (endsAt: number, now: number): number => Math.max(0, Math.ceil((endsAt - now) / 1000))

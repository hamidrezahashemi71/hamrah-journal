import { formatScaled, parseDecimalToScaled } from '../../../../shared/price.ts'
import { frameWithinCap, RiskFrameBpSchema, type FrameFigures, type RiskFrame } from '../../../../shared/schemas/risk-frame.ts'

/**
 * **«ریسک هر نماد»'s rows, decided** (RISK-FRAME-1, D-1207) — pure: what a box reads as, what a row says of itself, whether
 * it changed, and what a save sends. `SymbolRiskBlock.tsx` only draws it.
 *
 * Text boxes read at two decimals into basis points, for CLAUDE.md rule 1's reason (the account's own thresholds do the same:
 * `1.00` is 100). Empty is "none from this symbol" — the account's own limit applies — never zero.
 */
export interface FrameTexts {
  readonly perTrade: string
  readonly dayCap: string
}
export type FrameBox = keyof FrameTexts

const TWO_DECIMALS = 100

/** A frame as its boxes show it: `0.50`, or empty for none. */
export function textsOf(frame: FrameFigures): FrameTexts {
  const text = (bp: number | null): string => (bp === null ? '' : formatScaled(bp, TWO_DECIMALS))
  return { perTrade: text(frame.risk_per_trade_bp), dayCap: text(frame.day_loss_max_bp) }
}

/** One box: `null` when empty, the basis points it says, or `undefined` for what is not a percentage from 0.01 to 100.00. */
export function readBox(text: string): number | null | undefined {
  const trimmed = text.trim()
  if (trimmed === '') return null
  try {
    const bp = parseDecimalToScaled(trimmed, TWO_DECIMALS, 'threshold')
    return RiskFrameBpSchema.safeParse(bp).success ? bp : undefined
  } catch {
    return undefined
  }
}

/** What one row says of itself. */
export interface RowVerdict {
  /** The frame a save would write — null while a box refuses, or while the trade's risk is above the day's cap. */
  readonly frame: RiskFrame | null
  /** The boxes that are not a percentage: each its own error. */
  readonly refused: Readonly<Partial<Record<FrameBox, true>>>
  /** The trade's risk above the symbol's own day cap: the risk box's error, and «ذخیره» stays shut. */
  readonly aboveCap: boolean
  /** The trade's risk above the account's own limit, which then applies (the smaller of the two): one caution line. */
  readonly aboveAccount: boolean
}

export function rowVerdict(texts: FrameTexts, accountBp: number | null): RowVerdict {
  const risk = readBox(texts.perTrade)
  const cap = readBox(texts.dayCap)
  const refused: Partial<Record<FrameBox, true>> = {}
  if (risk === undefined) refused.perTrade = true
  if (cap === undefined) refused.dayCap = true
  const aboveAccount = typeof risk === 'number' && accountBp !== null && risk > accountBp
  if (risk === undefined || cap === undefined) return { frame: null, refused, aboveCap: false, aboveAccount }
  const frame = { risk_per_trade_bp: risk, day_loss_max_bp: cap }
  const aboveCap = !frameWithinCap(frame)
  return { frame: aboveCap ? null : frame, refused, aboveCap, aboveAccount }
}

/** Changed from what is stored — by what the boxes say, so `0.5` over a stored 0.50 is no edit. */
export function rowChanged(texts: FrameTexts, stored: FrameFigures): boolean {
  return readBox(texts.perTrade) !== stored.risk_per_trade_bp || readBox(texts.dayCap) !== stored.day_loss_max_bp
}

export interface SymbolRow {
  readonly symbol: string
  readonly stored: FrameFigures
  readonly texts: FrameTexts
}

/**
 * **What a save sends**: each changed row's frame, in the order shown — or `null` when one of them cannot be sent, which is
 * what keeps «ذخیره» shut. An unchanged row is never sent: what is stored passed the same rules.
 */
export function framesToSend(rows: readonly SymbolRow[], accountBp: number | null): readonly { readonly symbol: string; readonly frame: RiskFrame }[] | null {
  const sent: { symbol: string; frame: RiskFrame }[] = []
  for (const row of rows.filter((one) => rowChanged(one.texts, one.stored))) {
    const { frame } = rowVerdict(row.texts, accountBp)
    if (frame === null) return null
    sent.push({ symbol: row.symbol, frame })
  }
  return sent
}

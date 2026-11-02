import { formatMinorForInput } from '../../../shared/money.ts'
import { formatScaled } from '../../../shared/price.ts'
import { STATS_MIN_N, type Amount, type MoneyR } from '../../../shared/schemas/stats-figures.ts'

/**
 * **How `stats.md` writes a figure** (STATS-1A, D-899; shared with STATS-1B's blocks) — money first with its sign, its R
 * beside it and how many trades the R is of (R5), and a figure of fewer than `STATS_MIN_N` as its n alone (R2).
 */
export const HUNDREDTHS = 100
const PLAIN_SIGNS = /^-/

export const signed = (text: string): string => (text.startsWith('-') ? text.replace(PLAIN_SIGNS, '−') : `+${text}`)
export const money = (minor: number, currency: string): string => `${signed(formatMinorForInput(minor))} ${currency}`
export const plain = (minor: number, currency: string): string => `${formatMinorForInput(minor)} ${currency}`
export const pct = (bp: number | null): string => (bp === null ? 'not known' : `${formatScaled(bp, HUNDREDTHS)} %`)

/** Money first, then its R and how many trades the R is of — never an R alone (R5). */
export const moneyR = (figure: MoneyR, currency: string): string =>
  figure.r_hundredths === null ? `${money(figure.net_minor, currency)} · no R (no stop)` : `${money(figure.net_minor, currency)} · ${signed(formatScaled(figure.r_hundredths, HUNDREDTHS))}R (${String(figure.r_n)} with R)`

/** n, then the money and R — or, under STATS_MIN_N trades, n and no figure (the owner's ruling R2). */
export const amountCells = (amount: Amount, currency: string): string =>
  amount.n < STATS_MIN_N || amount.per_trade === null
    ? `${String(amount.n)} | small sample | —`
    : `${String(amount.n)} | ${moneyR(amount.sum, currency)} | ${moneyR(amount.per_trade, currency)}`

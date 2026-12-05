import { changeTone, signedPercent, type ChangeTone } from '../../../shared/percent.ts'
import { formatScaled } from '../../../shared/price.ts'
import type { DayResults } from '../../../shared/schemas/day-results.ts'
import { signedR } from '../cards/index.ts'

/**
 * **«کارنامهٔ روز» as data — pure** (DAY-STATS-1 §2.2–§2.3, D-1158): what the box, its folded rail and the narrow line say of
 * one day, from C1's answer (`DayResultsSchema` — «آمار»'s own functions, D-1155). Nothing is counted here: every figure is
 * the answer's, only placed, signed and toned. `veiled` is REQUIRED (D-1142's rule, the hosts' one reading of
 * `useBalanceVeil(accountId).veiled()`): hidden, no money and no balance anywhere — the net's R alone, the change as
 * «نسبت به شروع روز», no line about the balance moving.
 */
export type Tone = ChangeTone

/** A figure written as the box prints it — `−1.42R`, `+0.77%` — and its ink: profit, loss, or plain at exactly 0. */
export interface Figure {
  readonly text: string
  readonly tone: Tone
}

/** How many of a group have an R, when not every one does («R برای 4 از 9», «3 از 5») — never a sum passed off as the whole. */
export interface WithR {
  readonly n: number
  readonly of: number
}

/** One side's mean R; `partial` when fewer than all of its trades have one (data-integrity-reviewer M4). */
export interface Side {
  readonly r: Figure
  readonly partial: WithR | null
}

/** The box's lines, top to bottom (§2.2) — each present only when it has something true to say. */
export type Line =
  | { readonly key: 'none' }
  | { readonly key: 'trades'; readonly trades: number; readonly ideas: number | null; readonly open: number | null }
  | { readonly key: 'outcomes'; readonly wins: number; readonly losses: number; readonly flat: number | null }
  | { readonly key: 'net'; readonly moneyMinor: number | null; readonly r: Figure | null; readonly partial: WithR | null }
  | { readonly key: 'averages'; readonly win: Side | null; readonly loss: Side | null }
  | { readonly key: 'balance'; readonly startMinor: number; readonly endMinor: number; readonly change: Figure | null }
  | { readonly key: 'againstStart'; readonly change: Figure }
  | { readonly key: 'moved' }
  | { readonly key: 'adherence'; readonly yes: number; readonly of: number; readonly partly: number | null; readonly unanswered: number | null }
  | { readonly key: 'best'; readonly cardId: string; readonly r: Figure; readonly direction: 'LONG' | 'SHORT' | null; readonly occurredAt: string }

/**
 * The folded rail's one figure — the day's net in R (§11, decided A), only when EVERY closed trade has an R (M4): two
 * decimals, from ±10 R one decimal rounded against him; `label` the exact figure, for the rail's name.
 */
export type Rail =
  | { readonly shows: 'none' }
  | { readonly shows: 'partial'; readonly partial: WithR }
  | { readonly shows: 'r'; readonly figure: Figure; readonly label: string }

/** The narrow line (C3, point 7): trades, W · L, the net R when every closed trade has one — faint, no money. */
export interface Narrow {
  readonly trades: number
  readonly wins: number
  readonly losses: number
  readonly r: string | null
}

export interface DayResultsView {
  readonly lines: readonly Line[]
  readonly rail: Rail
  /** Null on a day with no #trade: the narrow line draws nothing there. */
  readonly narrow: Narrow | null
}

export function dayResultsView(results: DayResults, { veiled }: { veiled: boolean }): DayResultsView {
  const { trades, closed, adherence, best, balance } = results
  const net = closed.net
  const everyR = everyROf(closed)
  const lines: Line[] = trades.n === 0 ? [{ key: 'none' }] : [
    { key: 'trades', trades: trades.n, ideas: trades.ideas_n === trades.n ? null : trades.ideas_n, open: trades.open_n > 0 ? trades.open_n : null },
    { key: 'outcomes', wins: closed.wins.n, losses: closed.losses.n, flat: closed.flat_n > 0 ? closed.flat_n : null },
    ...netLines(closed.n, net, veiled),
    ...averagesLines(closed),
  ]
  lines.push(...balanceLines(balance, veiled))
  if (closed.n > 0) {
    const { yes, partly, unanswered } = adherence
    lines.push({ key: 'adherence', yes, of: closed.n, partly: partly > 0 ? partly : null, unanswered: unanswered > 0 ? unanswered : null })
  }
  const bestR = best?.figure.r_hundredths ?? null
  if (closed.n >= 2 && best !== null && bestR !== null) {
    lines.push({ key: 'best', cardId: best.card_id, r: rFigure(bestR), direction: best.direction, occurredAt: best.occurred_at })
  }
  return { lines, rail: railOf(closed.n, net, everyR), narrow: narrowOf(results) }
}

/**
 * The narrow line's figures (C3, D-1159) — the host's own read of them, with no veil to ask: they hold no money. Null on a
 * day with no #trade; the R only when every closed trade has one.
 */
export function narrowOf({ trades, closed }: DayResults): Narrow | null {
  if (trades.n === 0) return null
  const everyR = everyROf(closed)
  return { trades: trades.n, wins: closed.wins.n, losses: closed.losses.n, r: everyR === null ? null : signedR(everyR) }
}

/** The day's net R only when EVERY closed trade has one (M4) — never a partial sum passed off as the day's. */
function everyROf(closed: DayResults['closed']): number | null {
  const net = closed.net
  return net !== null && net.r_hundredths !== null && net.r_n === closed.n ? net.r_hundredths : null
}

type Net = DayResults['closed']['net']
type Balance = DayResults['balance']

function netLines(closedN: number, net: Net, veiled: boolean): Line[] {
  if (net === null || closedN === 0) return []
  const r = net.r_hundredths === null ? null : rFigure(net.r_hundredths)
  const partial = r !== null && net.r_n < closedN ? { n: net.r_n, of: closedN } : null
  return [{ key: 'net', moneyMinor: veiled ? null : net.net_minor, r, partial }]
}

/** Line 4: the mean R of a winner and of a loser (the R he MADE — ruled 17:30), each side only when it has an R. */
function averagesLines(closed: DayResults['closed']): Line[] {
  const win = sideOf(closed.wins)
  const loss = sideOf(closed.losses)
  return win === null && loss === null ? [] : [{ key: 'averages', win, loss }]
}

function sideOf(amount: DayResults['closed']['wins']): Side | null {
  const mean = amount.per_trade
  if (mean === null || mean.r_hundredths === null) return null
  return { r: rFigure(mean.r_hundredths), partial: mean.r_n < amount.n ? { n: mean.r_n, of: amount.n } : null }
}

/**
 * Line 5: the balance's start → end and the day's P/L over its start — toned by the P/L's OWN sign (a loss under 0.005 %
 * prints «0.00%» in the loss ink); no % of a start ≤ 0 (`pnl_bp` null, D-102). Hidden: the % alone, against the start.
 */
function balanceLines(balance: Balance, veiled: boolean): Line[] {
  if (balance === null) return []
  const change = balance.pnl_bp === null ? null : { text: signedPercent(balance.pnl_bp), tone: changeTone(balance.pnl_minor) }
  if (veiled) return change === null ? [] : [{ key: 'againstStart', change }]
  const lines: Line[] = [{ key: 'balance', startMinor: balance.start_minor, endMinor: balance.end_minor, change }]
  if (balance.moved_otherwise) lines.push({ key: 'moved' })
  return lines
}

const R_SCALE = 100
const TENTHS = 10
/** From ±10 R the rail's figure is six glyphs at two decimals — one too many for 30 px (§11's measure). */
const WIDE_R = 10 * R_SCALE

function railOf(closedN: number, net: Net, everyR: number | null): Rail {
  if (closedN === 0 || net === null) return { shows: 'none' }
  if (everyR === null) return { shows: 'partial', partial: { n: net.r_n, of: closedN } }
  return { shows: 'r', figure: { text: railText(everyR), tone: changeTone(everyR) }, label: signedR(everyR) }
}

/**
 * The rail's R without its unit: `−1.42`; from ±10 R one decimal, against him — a gain cut down, a loss pushed away from
 * zero (`Math.floor` of the tenths does both) — `+12.45` → `+12.4`, `−12.45` → `−12.5`. Integers only (rule 1).
 */
export function railText(hundredths: number): string {
  const sign = hundredths > 0 ? '+' : hundredths < 0 ? '−' : ''
  if (Math.abs(hundredths) < WIDE_R) return `${sign}${formatScaled(Math.abs(hundredths), R_SCALE)}`
  const tenths = Math.floor(hundredths / TENTHS)
  return `${sign}${formatScaled(Math.abs(tenths), TENTHS)}`
}

const rFigure = (hundredths: number): Figure => ({ text: signedR(hundredths), tone: changeTone(hundredths) })

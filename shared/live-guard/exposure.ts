import { riskForVolumeMinor, type InstrumentSpec } from '../risk.ts'
import type { LivePosition } from '../schemas/live.ts'
import type { TerminalOrder, TerminalPosition } from '../schemas/terminal.ts'
import { instrumentOf } from './budget.ts'
import { commissionForMinor, type CommissionReference } from './pyramid-sizing.ts'

/**
 * **What MetaTrader holds waiting at his press, and what it risks** (RISK-FRAME-1 session 2, D-1209; the plan's §1.4, §2.5).
 * Pure. The guard reads positions only, per tick, and a resting order moves neither the balance nor the positions — so the
 * send reads the terminal's own list once, at the press (`GET /snapshot`, uncached), and hands it to the synchronous gates.
 *
 * Every order is MetaTrader's own, his and the executor's alike, by ticket. **What one risks is S3's own formula** — entry to
 * stop at its volume (`riskForVolumeMinor`) plus two commission sides at the symbol's reference — priced **through
 * `instrumentOf`**, so an order whose price scale disagrees with the journal's row is unknown, never priced ten times off. A
 * stop-limit's `entry_scaled` is already its limit (`terminal.ts`), so every type is priced from its entry.
 *
 * **Nothing is guessed**: an order with no stop, a symbol with no row, a scale that disagrees, a commission not yet seen —
 * each makes the sum unknown with its reason, never a smaller number. The reader (`waiting.ts`) turns that into ✖.
 */
export type PendingRead =
  | { readonly state: 'read'; readonly login: number; readonly orders: readonly TerminalOrder[]; readonly positions: readonly TerminalPosition[] }
  /** Not read: no connector, no terminal, a terminal not connected to its server, or an answer not in the snapshot's shape. */
  | { readonly state: 'absent'; readonly reason: 'connector' | 'terminal' | 'disconnected' | 'unreadable' }
  /** The plan form's moment: it reads no snapshot, and says so under its rows (row 17). Never at a send. */
  | { readonly state: 'not-asked' }

export type OrderUnknown =
  | { readonly reason: 'no-stop'; readonly ticket: string }
  | { readonly reason: 'unpriced'; readonly symbol: string }
  | { readonly reason: 'scale'; readonly ticket: string; readonly symbol: string }
  | { readonly reason: 'exit-cost'; readonly symbol: string }

/** The commission of one side for a symbol: its newest opening deal's, or the instance's own (SIM, D-747); null when neither. */
export type CommissionOf = (symbol: string) => CommissionReference | null

/** One pending order's risk to its stop with both commission sides — or why it is not known. */
export function orderRiskMinor(order: TerminalOrder, instruments: ReadonlyMap<string, InstrumentSpec>, commissionOf: CommissionOf): number | OrderUnknown {
  if (order.stop_scaled === null) return { reason: 'no-stop', ticket: order.ticket }
  if (!instruments.has(order.symbol)) return { reason: 'unpriced', symbol: order.symbol }
  const instrument = instrumentOf(order, instruments)
  if (instrument === null) return { reason: 'scale', ticket: order.ticket, symbol: order.symbol }
  const reference = commissionOf(order.symbol)
  if (reference === null) return { reason: 'exit-cost', symbol: order.symbol }
  const lots = order.volume_lots_hundredths
  const distance_minor = riskForVolumeMinor({ instrument, entryScaled: order.entry_scaled, stopScaled: order.stop_scaled, volumeLotsHundredths: lots })
  return distance_minor + 2 * commissionForMinor(reference, lots)
}

export type PendingSum =
  | { readonly state: 'known'; readonly minor: number; readonly count: number }
  | { readonly state: 'unknown'; readonly unknown: OrderUnknown }

/**
 * **The orders' risk, summed** — every order but `own` (this plan's: a replace's old order is never counted, S7 says it),
 * only `symbol`'s when one is named. The first order not known makes the whole sum unknown.
 */
export function pendingRisk(
  orders: readonly TerminalOrder[], instruments: ReadonlyMap<string, InstrumentSpec>, commissionOf: CommissionOf,
  own: ReadonlySet<string>, symbol: string | null = null,
): PendingSum {
  let minor = 0
  let count = 0
  for (const order of orders) {
    if (own.has(order.ticket) || (symbol !== null && order.symbol !== symbol)) continue
    const risk = orderRiskMinor(order, instruments, commissionOf)
    if (typeof risk !== 'number') return { state: 'unknown', unknown: risk }
    minor += risk
    count += 1
  }
  return { state: 'known', minor, count }
}

/**
 * **A position the terminal holds that the guard's last read lacks** — opened since that read (data-integrity-reviewer's
 * MAJOR 4 on the plan). The positions a gate counts are the guard's (≤ 15 s old by S8); one the snapshot names beyond them
 * would be counted nowhere, so the rows that read positions say "unknown" instead. A position the guard holds and the
 * snapshot no longer does (closed since) is still counted: over. It compares tickets only: a held position's stop moved away,
 * or its volume grown (a netting login), since the guard's read is priced by S4 and S5 at the guard's figures for those
 * seconds, as S5 always has (data-integrity-reviewer, MODERATE, on commits 7–9; the queue's found list). S10 reads the
 * snapshot's stops too (`stack-gate.ts`).
 */
export function positionsMoved(snapshot: readonly Pick<TerminalPosition, 'ticket'>[], guard: readonly Pick<LivePosition, 'ticket'>[]): boolean {
  const known = new Set(guard.map((position) => position.ticket))
  return snapshot.some((position) => !known.has(position.ticket))
}

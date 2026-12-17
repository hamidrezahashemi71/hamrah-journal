import { pendingRisk, positionsMoved, type OrderUnknown, type PendingRead } from '../live-guard/exposure.ts'
import { referenceCommissions, type CommissionReference } from '../live-guard/pyramid-sizing.ts'
import type { Deal } from '../schemas/deal.ts'
import type { Direction } from '../schemas/primitives.ts'
import { symbolRoom, type Judged } from './day-gates.ts'
import type { GateReason } from './gate-reason.ts'

/**
 * **What is already waiting, as the send gates are handed it** (RISK-FRAME-1 session 2, D-1209; the plan's §1.4, §2.5) — the
 * terminal's own list read at the press (`exposure.ts`), and the two things only the journal knows beside it: the executor's
 * orders sent and not yet answered (no ticket yet, so in no snapshot), and this plan's own tickets, never counted.
 */
export interface PendingFacts {
  readonly read: PendingRead
  /** Another plan's executor order still SENT in its window (`isLiveAt`) — counted at its ledger `risk_minor`, by its plan's symbol and side. */
  readonly unanswered: readonly Unanswered[]
  /** Every `ORDER:` ticket this plan's own orders ever had, a replace's old one included: S7 says them, S5/S4/S10 never count them. */
  readonly own_tickets: readonly string[]
}

export interface Unanswered {
  readonly id: string
  /** Its plan's symbol and side; null only if the plan's row is gone — then it counts on every symbol, and matches every side. */
  readonly symbol: string | null
  readonly direction: Direction | null
  /** What it risks with its exit cost, as written at its send (`planRiskMinor`, migration 0044). */
  readonly risk_minor: number
}

/** The plan form's moment (PLAN-2, D-765): no snapshot is read on every edit, and its rows say so (row 17). */
export const NOT_ASKED: PendingFacts = { read: { state: 'not-asked' }, unanswered: [], own_tickets: [] }

/** What the gates that count the waiting list read of the send's facts — `SendFacts` is one, structurally (no import: no cycle). */
export interface WaitingFacts {
  readonly pendings: PendingFacts
  /** The account's MetaTrader login — the snapshot must be of it. */
  readonly login: number | null
  readonly judged: Judged & { readonly deals: readonly Deal[] }
  readonly commissionFallback?: CommissionReference | null
}

export type Waiting =
  | { readonly state: 'known'; readonly minor: number; readonly count: number }
  | { readonly state: 'unknown'; readonly reason: GateReason }

type Read = Extract<PendingRead, { readonly state: 'read' }>

/**
 * **The read a gate may judge by, or the ✖ that says why not** (D-1209; the plan's §1.4) — absent is ✖, never ✓: not read
 * (no connector, no terminal, not connected, unreadable — or not asked, which a send never is); another login's terminal
 * (S8's own words); a position the snapshot names that the guard's last read lacks — opened since: counted nowhere, so unknown.
 */
export function trustedRead(pendings: PendingFacts, login: number | null, guardPositions: Judged['facts']['positions']): Read | GateReason {
  const { read } = pendings
  if (read.state !== 'read') return { key: 'pending-unread' }
  if (login === null || read.login !== login) return { key: 'wrong-login', login: read.login }
  if (positionsMoved(read.positions, guardPositions)) return { key: 'positions-moved' }
  return read
}

const reasonOf = (unknown: OrderUnknown): GateReason => {
  if (unknown.reason === 'no-stop') return { key: 'pending-no-stop', ticket: unknown.ticket }
  if (unknown.reason === 'unpriced') return { key: 'pending-unpriced', symbol: unknown.symbol }
  if (unknown.reason === 'scale') return { key: 'pending-scale', ticket: unknown.ticket, symbol: unknown.symbol }
  return { key: 'exit-cost-unknown' } // S3's own: no commission of the symbol to price its two sides from
}

/**
 * **What is waiting, and what it risks** — MetaTrader's orders but this plan's own, priced as S3 prices a plan (`exposure.ts`,
 * the commission S3's: the newest opening deal of the symbol, else the instance's own), and another plan's unanswered sends at
 * their ledger risk. Only `symbol`'s when one is named (S4's clause); an unanswered send whose plan is gone counts on every one.
 */
export function waitingOf(facts: WaitingFacts, symbol: string | null = null): Waiting {
  const read = trustedRead(facts.pendings, facts.login, facts.judged.facts.positions)
  if ('key' in read) return { state: 'unknown', reason: read }
  const references = referenceCommissions(facts.judged.deals)
  const commissionOf = (of: string): CommissionReference | null => references[of] ?? facts.commissionFallback ?? null
  const orders = pendingRisk(read.orders, facts.judged.facts.instruments, commissionOf, new Set(facts.pendings.own_tickets), symbol)
  if (orders.state === 'unknown') return { state: 'unknown', reason: reasonOf(orders.unknown) }
  const sent = facts.pendings.unanswered.filter((one) => symbol === null || one.symbol === null || one.symbol === symbol)
  return { state: 'known', minor: orders.minor + sent.reduce((sum, one) => sum + one.risk_minor, 0), count: orders.count + sent.length }
}

/**
 * **S5's open-risk clause at the send** (D-1209; the plan's §2.5): the orders waiting take the room first — room under the
 * firm's limit, less what they risk, must still hold the plan's risk. Null when it does (or nothing waits: today's clause then
 * says it); the ✖ otherwise, naming the orders, positions and orders together, the plan and the limit.
 */
export function pendingOpenRisk(facts: WaitingFacts, roomMinor: number, riskMinor: number): GateReason | null {
  const waiting = waitingOf(facts)
  if (waiting.state === 'unknown') return waiting.reason
  if (waiting.count === 0 || roomMinor - waiting.minor >= riskMinor) return null
  const open = facts.judged.evaluation.prop?.open_risk ?? null
  if (open === null || open.used.state === 'unknown') return { key: 'prop-unknown', which: 'open-risk' }
  return { key: 'pending-low', n: waiting.count, sum_minor: open.used.open_risk_minor + waiting.minor, risk_minor: riskMinor, limit_minor: open.limit_minor }
}

/**
 * **S4's symbol clause** (D-1209; the plan's §2.4): where he gave the plan's symbol a day cap, its room — the cap less today's
 * realized loss on it and its positions' risk (`symbolRoom`), and at the send less its orders waiting too — must hold the
 * plan's risk. Null where it does or the symbol has no cap; the ✖ otherwise. `counted`: at the send; the form counts positions
 * only, and says so under its rows (row 17).
 */
export function symbolDayRefusal(facts: WaitingFacts, symbol: string | null, riskMinor: number | null, counted: boolean): GateReason | null {
  if (symbol === null) return null
  const room = symbolRoom(facts.judged, symbol)
  if (room === null) return null
  if (room === 'no-facts') return { key: 'no-facts' }
  if (room === 'unknown' || riskMinor === null) return { key: 'budget-unknown' }
  let left = room
  if (counted) {
    const waiting = waitingOf(facts, symbol)
    if (waiting.state === 'unknown') return waiting.reason
    left -= waiting.minor
  }
  return left >= riskMinor ? null : { key: 'symbol-low', symbol, room_minor: Math.max(0, left), risk_minor: riskMinor }
}

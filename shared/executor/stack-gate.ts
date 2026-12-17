import { atBreakEven } from '../live-guard/sizing-status.ts'
import type { Direction } from '../schemas/primitives.ts'
import type { GateReason } from './gate-reason.ts'
import { commentOf } from './settle.ts'
import { trustedRead, type WaitingFacts } from './waiting.ts'

/**
 * **S10 — one leg at a time, until break-even** (RISK-FRAME-1 session 2, D-1209; the plan's §1.5, §2.6): R10's condition as a
 * gate. At the press, for the plan's symbol and side:
 *
 * - **an open position** on them not at break-even (`atBreakEven`: the stop at the entry or beyond — a leg with no stop is
 *   not) → ✖, its ticket named. By the guard's last look (≤ 15 s by S8) AND MetaTrader's at the press: a stop moved back
 *   since the guard read it is seen (data-integrity-reviewer, MODERATE, on commits 7–9); `trustedRead` refuses a position
 *   the guard has not read at all;
 * - **a live pending order** on them → ✖: a valid order's stop lies on its loss side, so it is never at break-even. MetaTrader's
 *   own list, his hand orders with the executor's, less this plan's own (S7 says those); and another plan's send not yet
 *   answered, named by the comment the EA will give it (`H#…`);
 * - **not read**, another login, a position opened since the guard's read → ✖ (absent is ✖, never ✓).
 *
 * A position at break-even lets the next leg be sent — the executor spec's own sentence for adds (§6). Send-only: the plan
 * form never draws it, as S7–S9. Silent: a row of the dialog, no alert of its own. Pure.
 */
export interface StackFacts extends Omit<WaitingFacts, 'judged'> {
  readonly plan: { readonly symbol: string | null; readonly direction: Direction | null }
  readonly judged: WaitingFacts['judged'] | null
}

export function s10Verdict(facts: StackFacts): { readonly pass: boolean; readonly reason: GateReason } {
  const said = (pass: boolean, reason: GateReason) => ({ pass, reason })
  const { symbol, direction } = facts.plan
  if (facts.judged === null || symbol === null || direction === null) return said(false, { key: 'no-facts' })
  const read = trustedRead(facts.pendings, facts.login, facts.judged.facts.positions)
  if ('key' in read) return said(false, read)
  const same = (one: { readonly symbol: string; readonly direction: Direction }): boolean => one.symbol === symbol && one.direction === direction

  const leg = [...facts.judged.facts.positions, ...read.positions].find((position) => same(position) && !atBreakEven(position))
  if (leg !== undefined) return said(false, { key: 'leg-before-be', side: direction, symbol, ticket: leg.ticket })
  const own = new Set(facts.pendings.own_tickets)
  const order = read.orders.find((one) => !own.has(one.ticket) && same(one))
  if (order !== undefined) return said(false, { key: 'order-live', side: direction, symbol, ticket: order.ticket })
  // Another plan's send, not yet answered: its plan's symbol and side — one whose plan is gone matches every one (over, never under).
  const sent = facts.pendings.unanswered.find((one) => (one.symbol ?? symbol) === symbol && (one.direction ?? direction) === direction)
  if (sent !== undefined) return said(false, { key: 'order-live', side: direction, symbol, ticket: commentOf(sent.id) })
  return said(true, { key: 'stack-ok', side: direction, symbol })
}

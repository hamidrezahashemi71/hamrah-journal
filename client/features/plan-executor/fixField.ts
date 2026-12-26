import type { GateRow, PlanField } from '../../../shared/executor/send-gates.ts'
import type { FieldFocus } from '../cards/kinds/types.ts'

/**
 * **Which box «اصلاح» opens the plan form on, for a ✖ row of the send dialog** (PLAN-2 item 2, D-768). Pure.
 *
 * The risk rows — S3's cap, S4's budget and S5's prop room — are all fixed by sizing down, so all three open on the
 * risk %; the R:R opens on the target; an incomplete plan on its first empty box. **Null is no «اصلاح»**: a row
 * the plan's own boxes cannot change — the press's moment (written today, still open: its expiry; one live order;
 * the EA; the switch), the day's rules (S6), or facts the guard has not read. A ✓ row has nothing to fix.
 */
const MISSING: Readonly<Record<PlanField, FieldFocus>> = {
  symbol: 'symbol', side: 'direction', entry: 'entry', stop: 'stop', target: 'target', lots: 'volume',
}

export function fixFieldOf(row: GateRow): FieldFocus | null {
  if (row.pass) return null
  const { reason } = row
  switch (reason.key) {
    case 'incomplete': return reason.missing[0] === undefined ? null : MISSING[reason.missing[0]]
    case 'stop-side': return 'stop'
    case 'target-side': return 'target'
    case 'rr-below': return 'target'
    case 'target2-side': return 'target' // a two-target plan (D-1237): its second box is beside the first; a half's lots beside the total
    case 'rr-parts-below': return 'target'
    case 'half-empty': return 'volume'
    case 'half-below-min': return 'volume'
    case 'half-off-step': return 'volume'
    case 'risk-above': return 'risk'
    case 'risk-above-symbol': return 'risk'
    case 'budget-low': return 'risk'
    case 'prop-low': return 'risk'
    case 'symbol-low': return 'risk' // S4's symbol room and S5's room with the orders waiting (D-1209): sized down, as their account rows
    case 'pending-low': return 'risk'
    default: return null
  }
}

import { bpText } from '../../../shared/live-guard/prop.ts'
import { formatMinorForInput } from '../../../shared/money.ts'
import type { StoredDayFacts } from '../../../shared/schemas/day-review.ts'

/**
 * **The frozen facts' prop line** (PROP-1, D-648) — the limits in force that day, their basis, and the most an alert
 * saw of each. v6 froze them; an older snapshot, and a day with neither limit, say nothing of one.
 */
/** `markdown.ts`' own word for a figure no alert carried. */
const NOT_MEASURED = 'not measured'

export function propFactLines(facts: StoredDayFacts, currency: string): string[] {
  if (!('prop' in facts)) return []
  const { prop } = facts
  if (prop.open_risk_max_bp === null && prop.floating_loss_max_bp === null) return []
  const money = (minor: number | null): string => (minor === null ? NOT_MEASURED : `${formatMinorForInput(minor)} ${currency}`)
  const parts = [
    ...(prop.open_risk_max_bp === null ? [] : [`open risk limit ${bpText(prop.open_risk_max_bp)}%, most open risk ${money(prop.open_risk_peak_minor)}`]),
    ...(prop.floating_loss_max_bp === null ? [] : [`floating loss limit ${bpText(prop.floating_loss_max_bp)}%, most floating loss ${money(prop.floating_loss_peak_minor)}`]),
  ]
  const basis = prop.basis === 'equity_now' ? 'of equity' : prop.basis === 'balance_sod' ? 'of the balance at day start' : 'basis not logged'
  return [`- Prop rules: ${parts.join('; ')} (${basis}).`]
}

import { drawnLinkRefusal } from '../card-kinds/link.ts'
import type { MeasurementIssue } from './backup-clock.ts'
import type { Card } from './card.ts'

/**
 * **What `journal.json`'s plans must satisfy about each other before a restore touches anything** (PLAN-1, 0030) — the
 * two rules a CHECK cannot read off another row, refused here as sentences, before any image file is copied:
 *
 * - **the card a plan was drawn from is in the file, is an analysis, and is of the same account** — the repository's
 *   own rule (`drawnLinkRefusal`), so a restore cannot put back a link the journal would never have written;
 * - **an either/or group is one account's** — `scenarioWrites` never joins two accounts, and a file that does would
 *   show one account's alternative on another's plan.
 */
export function scenarioIssues(cards: readonly Card[]): MeasurementIssue[] {
  const byId = new Map(cards.map((card) => [card.id, card]))
  const accountOfGroup = new Map<string, string>()
  return cards.flatMap((card, index): MeasurementIssue[] => {
    const issues: MeasurementIssue[] = []
    if (card.analysis_card_id !== null) {
      const refusal = drawnLinkRefusal(card, byId.get(card.analysis_card_id) ?? null)
      if (refusal !== null) issues.push({ path: ['cards', index, 'analysis_card_id'], message: `card ${card.id}: ${refusal} — this backup is damaged` })
    }
    if (card.scenario_group_id !== null) {
      const account = accountOfGroup.get(card.scenario_group_id)
      if (account === undefined) accountOfGroup.set(card.scenario_group_id, card.account_id)
      else if (account !== card.account_id) {
        issues.push({ path: ['cards', index, 'scenario_group_id'], message: `card ${card.id}: its either/or group ${card.scenario_group_id} holds plans of two accounts — this backup is damaged` })
      }
    }
    return issues
  })
}

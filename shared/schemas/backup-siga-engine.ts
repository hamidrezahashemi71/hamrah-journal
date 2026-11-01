import { z } from 'zod'

import { AiQualityLabelSchema, type AiQualityLabel } from './ai-quality-label.ts'
import { PlanConditionEventSchema, type PlanConditionEvent } from './plan-condition.ts'

/** One problem, as `ctx.addIssue` takes it — `backup-guard.ts`'s shape. */
interface Issue {
  readonly path: (string | number)[]
  readonly message: string
}

/**
 * **SIG-A engine's two lists, in a backup** (0053, D-860) — spread into `BackupShapeSchema`. Optional, as every list since
 * 0015: a file from before 0053 holds neither, and the journal is replaced as that file was. What a plan's rules met, and
 * a blind label written once, cannot be had again — so a restore must not lose them.
 */
export const SIGA_ENGINE_BACKUP_SHAPE = {
  plan_condition_events: z.array(PlanConditionEventSchema).optional(),
  ai_quality_labels: z.array(AiQualityLabelSchema).optional(),
}

interface Held {
  readonly plan_condition_events?: readonly PlanConditionEvent[] | undefined
  readonly ai_quality_labels?: readonly AiQualityLabel[] | undefined
  readonly signals?: readonly { readonly id: string; readonly account_id: string }[] | undefined
  readonly ai_messages?: readonly { readonly id: string }[] | undefined
}

/**
 * **0053's two lists, judged before a restore touches anything**: each id once; one rule per plan and condition, one
 * label per signal and per plan — the tables' UNIQUEs; and each about a card, a signal and an answer the file holds, of
 * its own account.
 */
export function sigaEngineIssues(backup: Held, cardAccounts: ReadonlyMap<string, string>): Issue[] {
  const issues: Issue[] = []
  const ids = new Set<string>()
  const rules = new Set<string>()
  ;(backup.plan_condition_events ?? []).forEach((event, index) => {
    if (ids.has(event.id)) issues.push({ path: ['plan_condition_events', index, 'id'], message: `rule ${event.id} is in this backup twice — this backup is damaged` })
    ids.add(event.id)
    const rule = `${event.card_id}/${event.condition}`
    if (rules.has(rule)) issues.push({ path: ['plan_condition_events', index, 'condition'], message: `one plan holds its ${event.condition} rule twice — this backup is damaged` })
    rules.add(rule)
    if (cardAccounts.get(event.card_id) !== event.account_id) {
      issues.push({ path: ['plan_condition_events', index, 'card_id'], message: `a rule of ${event.broker_day} is about plan ${event.card_id}, which this backup does not hold on its account` })
    }
  })

  const signalAccounts = new Map((backup.signals ?? []).map((signal) => [signal.id, signal.account_id]))
  const messages = new Set((backup.ai_messages ?? []).map((message) => message.id))
  const labelIds = new Set<string>()
  const labelled = new Set<string>()
  ;(backup.ai_quality_labels ?? []).forEach((label, index) => {
    if (labelIds.has(label.id)) issues.push({ path: ['ai_quality_labels', index, 'id'], message: `label ${label.id} is in this backup twice — this backup is damaged` })
    labelIds.add(label.id)
    const about = label.signal_id === null ? `card/${label.card_id ?? ''}` : `signal/${label.signal_id}`
    if (labelled.has(about)) issues.push({ path: ['ai_quality_labels', index], message: `one ${label.signal_id === null ? 'plan' : 'signal'} holds two labels — this backup is damaged` })
    labelled.add(about)
    const owner = label.signal_id === null ? cardAccounts.get(label.card_id ?? '') : signalAccounts.get(label.signal_id)
    if (owner !== label.account_id) {
      issues.push({ path: ['ai_quality_labels', index], message: `a label of ${label.broker_day} is about something this backup does not hold on its account` })
    }
    if (!messages.has(label.message_id)) {
      issues.push({ path: ['ai_quality_labels', index, 'message_id'], message: `a label of ${label.broker_day} came in an answer this backup does not hold` })
    }
  })
  return issues
}

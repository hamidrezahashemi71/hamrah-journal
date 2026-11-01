import type { Backup } from '../../shared/schemas/backup.ts'
import type { Db } from '../db/connection.ts'
import { putBackQualityLabel } from '../repository/ai-quality-labels.ts'
import { putBackPlanConditionEvent } from '../repository/plan-condition-events.ts'

/**
 * **What plans' rules met, and the blind quality labels, put back by a restore** (0053, SIG-A engine, D-860) — inside the
 * restore's one transaction, **after the cards, the signals and «گفت‌وگو»'s answers** each row names. The file's own
 * only: the journal's went with its accounts a moment ago, and a file from before 0053 holds neither (D-541's rule).
 */
export function putBackSigaEngineRows(db: Db, journal: Backup): void {
  for (const event of journal.plan_condition_events ?? []) putBackPlanConditionEvent(db, event)
  for (const label of journal.ai_quality_labels ?? []) putBackQualityLabel(db, label)
}

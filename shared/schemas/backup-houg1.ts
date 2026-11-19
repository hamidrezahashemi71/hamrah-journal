import { z } from 'zod'

import { isAskedKind } from '../after-result/asks.ts'
import type { HeldCard } from './backup-smb7b.ts'
import { EntryTriggerRowSchema, type EntryTriggerRow } from './entry-trigger.ts'

/** One problem, as `ctx.addIssue` takes it — `backup-guard.ts`'s shape. */
interface Issue {
  readonly path: (string | number)[]
  readonly message: string
}

/**
 * **What brought him in, in a backup** (0076, HOUG-1, D-1024) — spread into `BackupShapeSchema`. Optional, as every list
 * since 0015: a file from before 0076 holds none, and its trades restore with none — never back-filled.
 */
export const HOUG1_BACKUP_SHAPE = {
  entry_triggers: z.array(EntryTriggerRowSchema).optional(),
}

interface Held {
  readonly entry_triggers?: readonly EntryTriggerRow[] | undefined
}

/**
 * **0076's list, judged before a restore touches anything** — 0060's rules (`contextAnswerIssues`): one answer per card,
 * the table's key; each about a card the file holds on its own account, of a kind that is asked (a result settles it —
 * the registry, never a kind named), that MetaTrader holds (the route's own rule, `afterResultRefusal`).
 */
export function entryTriggerIssues(backup: Held, cards: ReadonlyMap<string, HeldCard>): Issue[] {
  const issues: Issue[] = []
  const seen = new Set<string>()
  ;(backup.entry_triggers ?? []).forEach((row, index) => {
    const path = ['entry_triggers', index, 'card_id']
    if (seen.has(row.card_id)) issues.push({ path, message: `card ${row.card_id} holds two answers to what brought him in — this backup is damaged` })
    seen.add(row.card_id)
    const card = cards.get(row.card_id)
    if (card?.account_id !== row.account_id || !isAskedKind(card.kind)) {
      issues.push({ path, message: `what brought him in is about card ${row.card_id}, which this backup does not hold as a trade of its account` })
    } else if (card.mt5_ticket === null && card.mt5_position_ticket === null) {
      issues.push({ path, message: `what brought him in is about card ${row.card_id}, a trade MetaTrader does not hold — it is never asked` })
    }
  })
  return issues
}

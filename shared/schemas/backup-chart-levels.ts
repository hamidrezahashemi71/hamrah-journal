import { z } from 'zod'

import { ChartLevelRowSchema, type ChartLevelRow } from './chart-level.ts'

interface Issue {
  readonly path: (string | number)[]
  readonly message: string
}

/**
 * **His chart levels, in a backup** (0089, CHART-1, D-1127) — spread into the executor's shape beside `plan_chart_lines`
 * (`backup-executor.ts`), the other half of what the journal draws on his chart. Optional, as every list since 0018: a
 * file from before 0089 holds none and restores with none — nothing is back-filled. Removed levels are in it too: a row
 * is the record of what he drew that day, and the undo brings back the same row.
 */
export const CHART_LEVELS_BACKUP_SHAPE = {
  chart_levels: z.array(ChartLevelRowSchema).optional(),
}

interface HeldInstrument {
  readonly account_id: string
  readonly symbol: string
}

interface HeldCard {
  readonly account_id: string
}

/**
 * Judged before a restore touches anything (the plan's §4): an id once (the key), a level of an account the file holds, on
 * a symbol that account defines in the file (the table's composite FK), and a card it names one of the file's of the
 * same account (CHART-1D's; the table holds only that the card exists — the reviewer's note 6). Each row's own rules —
 * the scale, the day, the zone's order, the kind, the label, the instants' order — are its schema's.
 */
export function chartLevelIssues(
  levels: readonly ChartLevelRow[], accountIds: ReadonlySet<string>, instruments: readonly HeldInstrument[], cards: ReadonlyMap<string, HeldCard>,
): Issue[] {
  const issues: Issue[] = []
  const defined = new Set(instruments.map((instrument) => `${instrument.account_id} ${instrument.symbol}`))
  const seen = new Set<string>()
  levels.forEach((level, index) => {
    if (seen.has(level.id)) issues.push({ path: ['chart_levels', index, 'id'], message: `chart_levels contains ${level.id} twice — this backup is damaged` })
    seen.add(level.id)
    if (!accountIds.has(level.account_id)) {
      issues.push({ path: ['chart_levels', index, 'account_id'], message: `the chart level ${level.id} belongs to account ${level.account_id}, which is not in this backup` })
    } else if (!defined.has(`${level.account_id} ${level.symbol}`)) {
      issues.push({ path: ['chart_levels', index, 'symbol'], message: `the chart level ${level.id} is on ${level.symbol}, which its account does not define in this backup` })
    }
    if (level.source_card_id !== null && cards.get(level.source_card_id)?.account_id !== level.account_id) {
      issues.push({ path: ['chart_levels', index, 'source_card_id'], message: `the chart level ${level.id} names card ${level.source_card_id}, which is not a card of its account in this backup` })
    }
  })
  return issues
}

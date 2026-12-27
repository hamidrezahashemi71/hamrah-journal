import { z } from 'zod'

import { isClosable } from '../card-kinds/link.ts'
import type { Card } from './card.ts'
import { OutsideCardSchema, type OutsideCard } from './outside-card.ts'
import { PlanDoorAccountSchema, type PlanDoorAccount } from './plan-doors.ts'
import { PlanInboxRowSchema, wasOffered, type PlanInboxRow } from './plan-inbox.ts'

interface Issue {
  readonly path: (string | number)[]
  readonly message: string
}

/**
 * **«پلن از چت» in a backup** (0098, SCAN-2, D-1261): each account's two doors, the cards born from outside text and the
 * plan folder's files. A module's rows go in every backup as core's do (the modules spec §3 rule 4). Optional, as every list
 * since 0018: a file from before 0098 holds none, and restores with every door off and no record.
 */
export const PLAN_DOORS_BACKUP_SHAPE = {
  plan_door_accounts: z.array(PlanDoorAccountSchema).optional(),
  outside_cards: z.array(OutsideCardSchema).optional(),
  plan_inbox: z.array(PlanInboxRowSchema).optional(),
}

interface Held {
  readonly plan_door_accounts?: readonly PlanDoorAccount[] | undefined
  readonly outside_cards?: readonly OutsideCard[] | undefined
  readonly plan_inbox?: readonly PlanInboxRow[] | undefined
}

/**
 * Judged before a restore touches anything — every key and every reference of the three tables, for each row's own rules are
 * its schema's: a doors row once per account; an outside row once per card, a block's on a plan (the registry's `isClosable`,
 * no kind named; SCAN-3's log names an analysis, so its source is not asked); a file once **by its name alone**, and its block
 * once among an account's offered rows (`uq_plan_inbox_block`); every account and card in the file, a taken file's card its
 * own account's.
 */
export function planDoorIssues(backup: Held, accountIds: ReadonlySet<string>, cards: ReadonlyMap<string, Pick<Card, 'kind' | 'account_id'>>): Issue[] {
  const issues: Issue[] = []
  const doors = new Set<string>()
  ;(backup.plan_door_accounts ?? []).forEach((row, index) => {
    const at = ['plan_door_accounts', index, 'account_id']
    if (doors.has(row.account_id)) issues.push({ path: at, message: `plan_door_accounts holds account ${row.account_id} twice — this backup is damaged` })
    doors.add(row.account_id)
    if (!accountIds.has(row.account_id)) issues.push({ path: at, message: `a plan door belongs to account ${row.account_id}, which is not in this backup` })
  })
  const outside = new Set<string>()
  ;(backup.outside_cards ?? []).forEach((row, index) => {
    const at = ['outside_cards', index, 'card_id']
    if (outside.has(row.card_id)) issues.push({ path: at, message: `outside_cards holds card ${row.card_id} twice — this backup is damaged` })
    outside.add(row.card_id)
    const card = cards.get(row.card_id)
    if (card === undefined) issues.push({ path: at, message: `a card from outside text is ${row.card_id}, which is not in this backup` })
    else if (row.source !== 'SCAN_LOG' && !isClosable(card.kind)) issues.push({ path: at, message: `a plan block made ${row.card_id}, which is not a plan` })
  })
  const files = new Set<string>()
  const offered = new Set<string>()
  ;(backup.plan_inbox ?? []).forEach((row, index) => {
    const at = (column: string): (string | number)[] => ['plan_inbox', index, column]
    if (files.has(row.file_name)) issues.push({ path: at('file_name'), message: `plan_inbox holds ${row.file_name} twice — this backup is damaged` })
    files.add(row.file_name)
    if (row.account_id !== null && !accountIds.has(row.account_id)) issues.push({ path: at('account_id'), message: `${row.file_name} belongs to account ${row.account_id}, which is not in this backup` })
    if (wasOffered(row.state)) {
      const block = `${row.account_id ?? ''}/${row.block_sha256 ?? ''}`
      if (offered.has(block)) issues.push({ path: at('block_sha256'), message: `the block of ${row.file_name} was offered twice — this backup is damaged` })
      offered.add(block)
    }
    if (row.card_id !== null && cards.get(row.card_id)?.account_id !== row.account_id) issues.push({ path: at('card_id'), message: `${row.file_name} names a card this backup does not hold on its account` })
  })
  return issues
}

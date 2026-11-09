import { z } from 'zod'

import { getCardKind, type CardKindId } from '../card-kinds/index.ts'
import { TradeContextRowSchema, type TradeContextRow } from './trade-context.ts'

/** One problem, as `ctx.addIssue` takes it — `backup-guard.ts`'s shape. */
interface Issue {
  readonly path: (string | number)[]
  readonly message: string
}

/**
 * **SMB7-B's five context answers, in a backup** (0060, D-935) — spread into `BackupShapeSchema`. Optional, as every
 * list since 0015: a file from before 0060 holds none, and its trades restore with none — never asked, never back-filled.
 * Each row passes `TradeContextRowSchema`, so a skip followed by an answer is refused here as the route refuses it.
 */
export const SMB7B_BACKUP_SHAPE = {
  trade_context_answers: z.array(TradeContextRowSchema).optional(),
}

interface Held {
  readonly trade_context_answers?: readonly TradeContextRow[] | undefined
}

export interface HeldCard {
  readonly account_id: string
  readonly kind: CardKindId
  readonly mt5_ticket: string | null
  readonly mt5_position_ticket: string | null
}

/**
 * **0060's list, judged before a restore touches anything**: one set per card — the table's key; each about a card the
 * file holds on its own account, of a kind that asks (the registry's `contextAsk` — the #trade), that MetaTrader holds
 * (a ticket behind it — the route's own rule, `contextRefusal`; `data-integrity-reviewer`, m2). Read off the registry,
 * never a kind named.
 */
export function contextAnswerIssues(backup: Held, cards: ReadonlyMap<string, HeldCard>): Issue[] {
  const issues: Issue[] = []
  const seen = new Set<string>()
  ;(backup.trade_context_answers ?? []).forEach((row, index) => {
    if (seen.has(row.card_id)) issues.push({ path: ['trade_context_answers', index, 'card_id'], message: `card ${row.card_id} holds two sets of context answers — this backup is damaged` })
    seen.add(row.card_id)
    const card = cards.get(row.card_id)
    if (card?.account_id !== row.account_id || getCardKind(card.kind).contextAsk === 'none') {
      issues.push({ path: ['trade_context_answers', index, 'card_id'], message: `context answers are about card ${row.card_id}, which this backup does not hold as a trade of its account` })
    } else if (card.mt5_ticket === null && card.mt5_position_ticket === null) {
      issues.push({ path: ['trade_context_answers', index, 'card_id'], message: `context answers are about card ${row.card_id}, a trade MetaTrader does not hold — it is never asked` })
    }
  })
  return issues
}

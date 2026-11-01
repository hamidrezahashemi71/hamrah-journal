import { z } from 'zod'

import { getCardKind, type CardKindId } from '../card-kinds/index.ts'
import { drawnLinkRefusal } from '../card-kinds/link.ts'
import { BreakoutSnapshotSchema, type BreakoutSnapshot } from './breakout.ts'

/** One problem, as `ctx.addIssue` takes it — `backup-guard.ts`'s shape. */
interface Issue {
  readonly path: (string | number)[]
  readonly message: string
}

/**
 * **BRK-1's snapshots, in a backup** (0054, D-867) — spread into `BackupShapeSchema`. Optional, as every list since 0015:
 * a file from before 0054 holds none, and its cards restore with none — never computed again from today's bars, so a
 * restore never back-fills (the brief). A snapshot is a reading of a moment that cannot be read again.
 */
export const BRK1_BACKUP_SHAPE = {
  breakout_snapshots: z.array(BreakoutSnapshotSchema).optional(),
}

interface Held {
  readonly breakout_snapshots?: readonly BreakoutSnapshot[] | undefined
}

export interface HeldCard {
  readonly account_id: string
  readonly kind: CardKindId
}

/**
 * **0054's list, judged before a restore touches anything**: one snapshot per card — the table's key; each about a card the
 * file holds on its own account, of a kind that has a breakout moment; and the link it records, if any, by the rule the
 * card's own link column is held to. Read off the registry, never a kind named.
 */
export function breakoutIssues(backup: Held, cards: ReadonlyMap<string, HeldCard>): Issue[] {
  const issues: Issue[] = []
  const seen = new Set<string>()
  ;(backup.breakout_snapshots ?? []).forEach((snapshot, index) => {
    if (seen.has(snapshot.card_id)) issues.push({ path: ['breakout_snapshots', index, 'card_id'], message: `card ${snapshot.card_id} holds two breakout snapshots — this backup is damaged` })
    seen.add(snapshot.card_id)
    const card = cards.get(snapshot.card_id)
    if (card?.account_id !== snapshot.account_id || getCardKind(card.kind).breakout === 'none') {
      issues.push({ path: ['breakout_snapshots', index, 'card_id'], message: `a breakout snapshot is about card ${snapshot.card_id}, which this backup does not hold as a plan or trade of its account` })
      return
    }
    // The link it records is held to the rule of the card's own link column (`drawnLinkRefusal`, 0030).
    const auto = snapshot.auto_analysis_card_id
    const refusal = auto === null ? null : drawnLinkRefusal({ id: snapshot.card_id, kind: card.kind, account_id: card.account_id, analysis_card_id: auto }, cards.get(auto) ?? null)
    if (refusal !== null) issues.push({ path: ['breakout_snapshots', index, 'auto_analysis_card_id'], message: `a breakout snapshot's automatic link: ${refusal}` })
  })
  return issues
}

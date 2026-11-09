import type { Backup } from '../../shared/schemas/backup.ts'
import type { Db } from '../db/connection.ts'
import { listAllBreakoutSnapshots } from '../repository/breakout-snapshots.ts'
import { listAllContextAnswers, putBackContextAnswers } from '../repository/trade-context.ts'
import { putBackBreakouts } from './restore-breakouts.ts'

/**
 * **A card's frozen facts of its own tables, both ways through a backup** — each #plan's and #trade's breakout snapshot
 * (0054, BRK-1) and each #trade's five context answers (0060, SMB7-B, D-935). One side table per fact, keyed on the
 * card, written once and never again: read whole into `journal.json`, put back verbatim after the cards they are
 * about. A file from before a table holds none of its rows, and its cards get none — never computed, never back-filled.
 * Gathered here when the second would have taken `export.ts` and `restore.ts` past their ceilings.
 */
export function cardFactsOf(db: Db): Pick<Backup, 'breakout_snapshots' | 'trade_context_answers'> {
  return { breakout_snapshots: listAllBreakoutSnapshots(db), trade_context_answers: listAllContextAnswers(db) }
}

/** Inside the restore's one transaction, after the cards each row is about and links. */
export function putBackCardFacts(db: Db, journal: Backup): void {
  putBackBreakouts(db, journal)
  for (const row of journal.trade_context_answers ?? []) putBackContextAnswers(db, row)
}

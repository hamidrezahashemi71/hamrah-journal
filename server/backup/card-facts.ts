import { runOfBackup } from '../../shared/schemas/backup-prep1.ts'
import type { Backup } from '../../shared/schemas/backup.ts'
import type { Db } from '../db/connection.ts'
import { listAllBreakoutSnapshots } from '../repository/breakout-snapshots.ts'
import { listAllOutsideCards, putBackOutsideCard } from '../repository/outside-cards.ts'
import { deleteEveryInboxRow, listAllInboxRows, putBackInboxRow } from '../repository/plan-inbox.ts'
import { listAllDayRoutines, putBackDayRoutine } from '../repository/day-routines.ts'
import { listAllPrepLevels, listAllPrepRuns, putBackPrepLevel, putBackPrepRun } from '../repository/prep.ts'
import { listAllContextAnswers, putBackContextAnswers } from '../repository/trade-context.ts'
import { listAllEntryTriggers, putBackEntryTrigger } from '../repository/entry-triggers.ts'
import { putBackBreakouts } from './restore-breakouts.ts'

/**
 * **A card's frozen facts of its own tables, both ways through a backup** — each #plan's and #trade's breakout snapshot
 * (0054, BRK-1) and each #trade's five context answers (0060, SMB7-B, D-935). One side table per fact, keyed on the
 * card, written once and never again: read whole into `journal.json`, put back verbatim after the cards they are
 * about. A file from before a table holds none of its rows, and its cards get none — never computed, never back-filled.
 * Gathered here when the second would have taken `export.ts` and `restore.ts` past their ceilings.
 *
 * **And the 09:30 prep the journal made a card from** (0061, PREP-1, D-938): each run — frozen but for its card's link
 * — then its levels, after the cards a run links. Here for the same ceilings, and the same order.
 *
 * **And the day's routine rows** (0062, SMB7-C): after the cards, since a row may name its No-Trade note. His «تأیید پرپ»
 * lives there since 0062; a pre-0062 file's run still saying it is refused by the pre-flight, never put back half.
 *
 * **And what brought him in** (0076, HOUG-1, D-1024): one row per trade, written once — 0060's way; since UX-12 item 8
 * (D-1094) on every leg the dialog answered together, before it on a position's first leg.
 *
 * **And the cards born from outside text, and the plan folder's files** (0098, SCAN-2, D-1261): the record of each card, and
 * the file a taken one names. **The folder's table is emptied first, whatever the file holds**: a refused file's row names no
 * account, so the accounts' wipe leaves it.
 */
export function cardFactsOf(db: Db): Pick<Backup, 'breakout_snapshots' | 'trade_context_answers' | 'entry_triggers' | 'prep_runs' | 'prep_levels' | 'day_routines' | 'outside_cards' | 'plan_inbox'> {
  return {
    breakout_snapshots: listAllBreakoutSnapshots(db), trade_context_answers: listAllContextAnswers(db), entry_triggers: listAllEntryTriggers(db), prep_runs: listAllPrepRuns(db), prep_levels: listAllPrepLevels(db),
    day_routines: listAllDayRoutines(db), outside_cards: listAllOutsideCards(db), plan_inbox: listAllInboxRows(db),
  }
}

/** Inside the restore's one transaction, after the cards each row is about and links. */
export function putBackCardFacts(db: Db, journal: Backup): void {
  putBackBreakouts(db, journal)
  for (const row of journal.trade_context_answers ?? []) putBackContextAnswers(db, row)
  for (const row of journal.entry_triggers ?? []) putBackEntryTrigger(db, row)
  for (const run of journal.prep_runs ?? []) putBackPrepRun(db, runOfBackup(run))
  for (const level of journal.prep_levels ?? []) putBackPrepLevel(db, level)
  for (const row of journal.day_routines ?? []) putBackDayRoutine(db, row)
  for (const row of journal.outside_cards ?? []) putBackOutsideCard(db, row)
  deleteEveryInboxRow(db)
  for (const row of journal.plan_inbox ?? []) putBackInboxRow(db, row)
}

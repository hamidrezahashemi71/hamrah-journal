import { definitionsOfAnOlderBackup } from '../../shared/definitions-before-0027.ts'
import { sourceNamed } from '../../shared/schemas/ai-source.ts'
import type { Backup } from '../../shared/schemas/backup.ts'
import type { Card } from '../../shared/schemas/card.ts'
import { nowIsoWithOffset } from '../../shared/time.ts'
import type { Db } from '../db/connection.ts'
import { createAccount } from '../repository/accounts.ts'
import { deleteEveryAiSource, listAllAiSources, putBackAiSource } from '../repository/ai-sources.ts'
import { putBackContextProposal } from '../repository/context-proposals.ts'
import { putBackDayContext } from '../repository/day-contexts.ts'
import { putBackDayMood } from '../repository/day-moods.ts'
import { putBackDayEnd } from '../repository/day-ends.ts'
import { putBackPause } from '../repository/day-pauses.ts'
import { putBackPlanDoors } from '../repository/plan-door-accounts.ts'
import { putBackScanAccount } from '../repository/scan-accounts.ts'
import { putBackLevelMove } from '../repository/level-moves.ts'
import { putBackSignal } from '../repository/signals.ts'
import { putBackDayReview, putBackSnapshot } from '../repository/day-reviews.ts'
import { defineInstrument } from '../repository/define-instrument.ts'
import { deleteEveryInstrument, putBackConfirmationHistory } from '../repository/instrument-records.ts'
import { deleteEverySetup, putBackSetup } from '../repository/setups.ts'

/**
 * **A backup's accounts, each with its own definitions of its symbols** (migration 0027, INSTR-1; D-261's gate).
 *
 * Together and before any card, because a card names only a symbol its own account defines (0027's
 * `symbol_is_defined_on_its_account`) — an account put back without its definitions could not take its cards.
 *
 * - **A backup that holds its definitions** gets exactly those back, with the evidence on them and the confirmations
 *   a fill replaced. `BackupSchema` has already refused a card that names what its account does not define.
 * - **A backup from before 0027 holds none**, because every account was then priced by the same two seeded rows.
 *   Each of its accounts that holds a card naming a symbol takes those two — 0027's own rule, so a journal restored
 *   from an old backup is the journal 0027 would have made of it. A symbol outside those two cannot be in such a
 *   backup; if one is, its card is refused by the foreign key and the whole restore rolls back, naming it.
 *
 * `deleteEveryInstrument` removes nothing in a journal — the accounts were deleted a moment ago and their definitions
 * went by cascade — and is there so that what stands afterwards is the backup's by this statement.
 */
export function putBackAccounts(db: Db, journal: Backup, now: Date): readonly Card[] {
  for (const account of journal.accounts) createAccount(db, account)
  deleteEveryInstrument(db)
  for (const row of journal.instruments ?? definitionsOfAnOlderBackup(journal.cards, nowIsoWithOffset(now))) {
    const written = defineInstrument(db, row)
    if (!written.ok) throw new Error(`the backup defines ${row.symbol} twice on one account`)
  }
  for (const row of journal.instrument_confirmation_history ?? []) putBackConfirmationHistory(db, row)
  // His daily reviews (0031): the file's own only. The journal's went with its accounts a moment ago, and a file from
  // before 0031 holds none — the journal is replaced as that file was (owner's ruling, 2026-10-13, D-541).
  for (const review of journal.day_reviews ?? []) putBackDayReview(db, review)
  for (const snapshot of journal.day_review_snapshots ?? []) putBackSnapshot(db, snapshot)
  // His day-context calls (0033), in the order the file holds them — the order they were written. None from an older file.
  for (const call of journal.day_contexts ?? []) putBackDayContext(db, call)
  for (const mood of journal.day_moods ?? []) putBackDayMood(db, mood) // 0038, likewise in the order written
  for (const end of journal.day_ends ?? []) putBackDayEnd(db, end) // 0043
  for (const pause of journal.day_pauses ?? []) putBackPause(db, pause) // 0088 — `pauseIssues` judged the whole list first, so the order is no matter
  for (const move of journal.position_level_moves ?? []) putBackLevelMove(db, move) // 0034
  for (const signal of journal.signals ?? []) putBackSignal(db, signal) // 0052: the shadow signals, in the order written
  for (const proposal of journal.context_proposals ?? []) putBackContextProposal(db, proposal) // 0052
  // His market-snapshot switches (0093): the file's own, his consent as it stood. None from an older file — every account off.
  for (const row of journal.scan_accounts ?? []) putBackScanAccount(db, row)
  for (const row of journal.plan_door_accounts ?? []) putBackPlanDoors(db, row) // 0098: «پلن از چت»'s two doors, likewise
  return putBackSettings(db, journal)
}

/**
 * **The setups and the AI sources a backup's cards name — before any card, which references both** (0029, SET-1).
 * Answers the cards to insert: the file's own, or — for an older file — the same cards naming the journal's sources.
 *
 * - **A backup that holds its setups** replaces both lists with its own: a restore is REPLACE (`restore.ts`), and the
 *   lists are part of the journal. Every card of the journal went with its account a moment ago, so nothing names a
 *   row being removed; `BackupSchema` has already refused a card that names what the file does not hold.
 * - **A backup from before 0029 holds neither list**, so it cannot replace them: **the journal's own stand** — a
 *   setup he has defined since is not something an older file may take away (the broker clock's rule, D-347). Its
 *   cards name only `SP2L@1.0` and `NONE`, which every journal holds and nothing can delete — and `SP2L@1.0` is never
 *   edited in place, so the answers such a file holds still belong to it (`isSetupInUse`). Their AI labels were made
 *   into sources as the file was read (`older-backup.ts`); each is matched to the journal's source **of the same id**
 *   — the two seeded ones, which a label named then and which are the same source under whatever name he has given
 *   them since: renaming renames everywhere, an old file included — **or else of the same name, whatever its
 *   capitals**; only a name the journal has never held, and a card of the file uses, is added. So a source he has
 *   renamed or hidden keeps its id, and the ids invented for the file are never written over one of his.
 */
function putBackSettings(db: Db, journal: Backup): readonly Card[] {
  if (journal.setups !== undefined) {
    deleteEverySetup(db)
    deleteEveryAiSource(db)
    for (const setup of journal.setups) putBackSetup(db, setup)
    for (const source of journal.ai_sources ?? []) putBackAiSource(db, source)
    return journal.cards
  }

  const used = new Set(journal.cards.map((card) => card.author_source_id))
  const mine = listAllAiSources(db)
  const idHere = new Map<string, string>()
  for (const source of (journal.ai_sources ?? []).filter((one) => used.has(one.id))) {
    // By id first: without it, a seeded source he has renamed would be inserted a second time under its own id (D-515).
    const same = mine.find((one) => one.id === source.id) ?? sourceNamed(mine, source.name)
    if (same === undefined) mine.push(putBackAiSource(db, source))
    idHere.set(source.id, same?.id ?? source.id)
  }
  return journal.cards.map((card) => (card.author_source_id === null ? card : { ...card, author_source_id: idHere.get(card.author_source_id) ?? card.author_source_id }))
}

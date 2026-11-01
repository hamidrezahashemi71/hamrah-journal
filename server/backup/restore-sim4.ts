import type { Backup } from '../../shared/schemas/backup.ts'
import type { Db } from '../db/connection.ts'
import { putBackMechanicalPlay } from '../repository/mechanical-plays.ts'
import { putBackSimPlayer } from '../repository/sim-players.ts'

/**
 * **The mechanical player's twins and plays, put back by a restore** (0055, SIM-4, D-882) — inside the restore's one
 * transaction, **after the accounts and the cards** each row names: a twin's marker comes back with it, so its cards stay
 * the player's, never editable as his. The file's own only: the journal's went with its accounts a moment ago, and a file
 * from before 0055 holds neither. His journal never gets this far with one: it refuses any SIM account (SIM-D7).
 */
export function putBackSim4Rows(db: Db, journal: Backup): void {
  for (const player of journal.sim_players ?? []) putBackSimPlayer(db, player)
  for (const play of journal.mechanical_plays ?? []) putBackMechanicalPlay(db, play)
}

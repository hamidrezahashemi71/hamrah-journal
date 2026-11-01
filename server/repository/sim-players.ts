import { SimPlayerSchema, type SimPlayer } from '../../shared/schemas/sim-player.ts'
import type { JournalInstance } from '../../shared/sim/instance.ts'
import type { Db } from '../db/connection.ts'

/**
 * **Which account is the mechanical player's twin, and its switch** (migration 0055, SIM-4, D-882).
 *
 * The one write the player's toggle makes besides creating the twin: `is_on` and `switched_at`. A twin is never
 * un-twinned — its marker goes only with its own account (CASCADE). **Only the simulator turns a player on**
 * (`turnPlayer` refuses in his journal, as the route does not exist there): the brief's "a WORK instance refuses the
 * toggle entirely", held at the route and here.
 */
const COLUMNS = 'account_id, of_account_id, is_on, switched_at, created_at'

interface Row { account_id: string; of_account_id: string | null; is_on: number; switched_at: string; created_at: string }
const rowOf = (row: unknown): SimPlayer => {
  const raw = row as Row
  return SimPlayerSchema.parse({ ...raw, is_on: raw.is_on === 1 })
}
const paramsOf = (player: SimPlayer) => ({ ...SimPlayerSchema.parse(player), is_on: player.is_on ? 1 : 0 })

export class PlayerRefused extends Error {}

/** The twin playing by `ofAccountId`'s rules, or null — his SIM account has none until his first switch-on. */
export function twinOf(db: Db, ofAccountId: string): SimPlayer | null {
  const row: unknown = db.prepare(`SELECT ${COLUMNS} FROM sim_players WHERE of_account_id = ?`).get(ofAccountId)
  return row === undefined ? null : rowOf(row)
}

/** The marker of a twin account, or null for any other account (his own, in particular). */
export function playerOf(db: Db, accountId: string): SimPlayer | null {
  const row: unknown = db.prepare(`SELECT ${COLUMNS} FROM sim_players WHERE account_id = ?`).get(accountId)
  return row === undefined ? null : rowOf(row)
}

export const isTwin = (db: Db, accountId: string): boolean => playerOf(db, accountId) !== null

/** Every twin's id — what the account lists and the views read the actor from. */
export function listTwinIds(db: Db): string[] {
  return db.prepare('SELECT account_id FROM sim_players ORDER BY account_id').all().map((row) => (row as { account_id: string }).account_id)
}

/** A new twin's marker — written in the transaction that creates the twin account (`server/sim/player/twin.ts`). */
export function addSimPlayer(db: Db, instance: JournalInstance, player: SimPlayer): void {
  if (instance !== 'SIM') throw new PlayerRefused('the mechanical player exists only in the simulator (SIM-4)')
  db.prepare(`INSERT INTO sim_players (${COLUMNS}) VALUES (@account_id, @of_account_id, @is_on, @switched_at, @created_at)`).run(paramsOf(player))
}

/** The switch. Refused outside the simulator, and on a twin whose account is gone. */
export function turnPlayer(db: Db, instance: JournalInstance, twinId: string, on: boolean, at: string): SimPlayer {
  if (instance !== 'SIM') throw new PlayerRefused('the mechanical player exists only in the simulator (SIM-4)')
  const player = playerOf(db, twinId)
  if (player === null) throw new PlayerRefused(`${twinId} is not a twin`)
  if (on && player.of_account_id === null) throw new PlayerRefused('its account is gone: this twin plays by nobody\'s rules')
  db.prepare('UPDATE sim_players SET is_on = ?, switched_at = ? WHERE account_id = ?').run(on ? 1 : 0, at, twinId)
  return { ...player, is_on: on, switched_at: at }
}

export function listAllSimPlayers(db: Db): SimPlayer[] {
  return db.prepare(`SELECT ${COLUMNS} FROM sim_players ORDER BY rowid`).all().map(rowOf)
}

/** A marker as it was, by a restore: the backup's pre-flight has already judged it. */
export function putBackSimPlayer(db: Db, player: SimPlayer): void {
  db.prepare(`INSERT INTO sim_players (${COLUMNS}) VALUES (@account_id, @of_account_id, @is_on, @switched_at, @created_at)`).run(paramsOf(player))
}

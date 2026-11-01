import type { RevisionActor } from '../../shared/schemas/card-revision.ts'
import type { Db } from '../db/connection.ts'
import { WriteRefused } from './refusals.ts'
import { isTwin } from './sim-players.ts'

/**
 * **A mechanical card is the player's record, never his to edit** (SIM-4, the brief's "never editable as his own";
 * UI_DESIGN_SYSTEM.md P5: an automatic creation is never presented as his decision).
 *
 * One rule, at the few places every owner write to a card passes: `appendRevision` — every write that leaves a
 * revision (a save, a link, a stop, an image, a closure, a missed mark) — and the writes that leave none (the bin, its
 * restore, a permanent delete, the tags, a day's delete). The twin's account itself is not edited by him either: its
 * binding is the player's login. The day sync's engine (`sync`) and the player (`system`) write the twin as before; a
 * restore puts rows back as recorded. His delete of the whole twin account is not refused — it is his to remove.
 */
export class MechanicalNotEditable extends WriteRefused {
  override name = 'MechanicalNotEditable'
}

const REFUSAL = 'this is a mechanical card — the simulator\'s player wrote it, and it is never edited as yours (SIM-4)'

/** An owner's write to a card of a twin account is refused; any other actor's passes. */
export function refuseOwnerOnTwinCard(db: Db, cardId: string, by: RevisionActor): void {
  if (by !== 'owner') return
  const row = db.prepare('SELECT account_id FROM cards WHERE id = ?').get(cardId) as { account_id: string } | undefined
  if (row !== undefined && isTwin(db, row.account_id)) throw new MechanicalNotEditable(REFUSAL)
}

/** His write to a twin account's day, or to the twin account itself. */
export function refuseOwnerOnTwinAccount(db: Db, accountId: string): void {
  if (isTwin(db, accountId)) throw new MechanicalNotEditable('this is the mechanical player\'s account — its cards and its binding are the player\'s (SIM-4)')
}

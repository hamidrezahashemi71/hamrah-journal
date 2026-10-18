import type { Alert, Fired } from '../../shared/live-guard/facts.ts'
import type { Account } from '../../shared/schemas/account.ts'
import type { Card } from '../../shared/schemas/card.ts'
import { parseShotName, parseShotNote, shotAlert, shotNoteSaid, shotTicket, type ShotName } from '../../shared/shots/shot-name.ts'
import { nowIsoWithOffset } from '../../shared/time.ts'
import type { Db } from '../db/connection.ts'
import { nextSortIndex } from '../domain/ordering.ts'
import { deleteMediaFiles, MAX_UPLOAD_BYTES, mediaRelativePath, writeMediaFile } from '../media/storage.ts'
import { listTicketedCards } from '../repository/card-batch.ts'
import { createCardImage, getMaxImageSortIndex, listImagesByCard } from '../repository/card-images.ts'
import { latestRevisionId } from '../repository/card-revisions.ts'
import type { ShotFiles } from './shot-files.ts'

/**
 * **The recorder's chart pictures become the cards' own images** (5L-C, owner's brief 2026-10-14, D-547). Called by
 * the live guard's tick, for the account it is watching.
 *
 * - **An ordinary card image**: the file under `data/media/`, a `card_images` row, `original_name` the shot's name —
 *   the same storage as a picture he pastes, so a backup, a restore and the AI export carry it with no change, and he
 *   deletes it the way he deletes any image.
 * - **The picture is taken in, so it is taken out** (D-547): file written, row inserted, and only then the shot removed
 *   from the Common folder. A shot can therefore never be attached twice, an image he deletes never comes back, and a
 *   restored backup finds nothing to attach again — with no table of its own. A crash between the row and the removal
 *   leaves the shot, and the next look finds the card already holding an image of that name: it removes the shot and
 *   adds nothing.
 * - **A shot waits for its card.** Automatic recording off, or a deal the day sync will write later: the picture stays
 *   in the folder and is attached on the look after the card exists. A card he deleted is not live, and gets nothing.
 * - **A missing picture never blocks anything.** A file that is not a PNG, or too large, is left where it is and
 *   reported once; the tick goes on.
 * - **A note is R21** (`shotAlert`): said once on the day view at level 1, and removed on the look after its alert is
 *   stored — so it is neither lost to a crash nor said again the next day.
 */
export interface ShotPassDeps {
  readonly db: Db
  readonly files: ShotFiles
  readonly mediaRoot: string
  readonly now: () => Date
  readonly newId: () => string
  readonly afterWrite?: () => void
  readonly report?: (cause: unknown) => void
}

export interface ShotPass {
  /** Attaches what can be attached; answers the R21 alerts of the notes not said yet. */
  look(input: { readonly account: Account; readonly login: number; readonly fired: readonly Fired[] }): Alert[]
}

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
/** A PNG's last chunk, `IEND`: its zero length, its name and its fixed CRC. */
const PNG_END = Buffer.from([0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82])
/** How long a picture may stay half-written before it is reported: the EA's own minute of moves. */
const INCOMPLETE_FOR_MS = 60_000

export function createShotPass(deps: ShotPassDeps): ShotPass {
  const { db, files } = deps
  const reported = new Set<string>()
  const report = (cause: unknown): void => { (deps.report ?? console.error)(cause) }
  /** Once per file and process: a file that stays bad is not reported on every five-second tick. */
  const once = (name: string, why: string): void => {
    if (reported.has(name)) return
    reported.add(name)
    report(new Error(`[shots] ${name} is left in the folder: ${why}`))
  }

  /**
   * **A picture still being written is waited for, never taken** (`data-integrity-reviewer`, 5L-C): the shot is removed
   * once it is on the card, so a half-written one would be the only copy, cut short. A PNG is whole when it ends with
   * its `IEND` chunk; until then it is left for the next tick, and said once only if it stays so for a minute.
   */
  const firstSeen = new Map<string, number>()
  function incomplete(name: string): false {
    const now = deps.now().getTime()
    const since = firstSeen.get(name) ?? now
    firstSeen.set(name, since)
    if (now - since >= INCOMPLETE_FOR_MS) once(name, 'still not a whole PNG after a minute')
    return false
  }

  /**
   * True when a row was written. **A burst is one line of the history** (FIELD-1E, scope-warden): the shots one look
   * attaches to one card share a revision by `system` — the first starts it, the rest join it by its id (`joins`).
   */
  function attach(card: Card, shot: ShotName, joins: Map<string, number | null>): boolean {
    const size = files.size(shot.name)
    if (size > MAX_UPLOAD_BYTES) return (once(shot.name, `${String(size)} bytes`), false)
    if (size < PNG_SIGNATURE.length + PNG_END.length) return incomplete(shot.name)
    const bytes = files.read(shot.name)
    if (!bytes.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE)) return (once(shot.name, 'not a PNG'), false)
    if (!bytes.subarray(bytes.length - PNG_END.length).equals(PNG_END)) return incomplete(shot.name)
    firstSeen.delete(shot.name)

    const already = listImagesByCard(db, card.id).some((image) => image.original_name === shot.name)
    if (!already) {
      const at = nowIsoWithOffset(deps.now())
      const id = deps.newId()
      const filePath = mediaRelativePath(id, '.png', at)
      writeMediaFile(deps.mediaRoot, filePath, bytes)
      try {
        createCardImage(db, {
          id, card_id: card.id, file_path: filePath, thumb_path: null, original_name: shot.name, mime_type: 'image/png',
          byte_size: bytes.byteLength, width: null, height: null, sort_index: nextSortIndex(getMaxImageSortIndex(db, card.id)), created_at: at,
        }, { by: 'system', join: joins.get(card.id) ?? null })
        joins.set(card.id, latestRevisionId(db, card.id))
      } catch (cause: unknown) {
        deleteMediaFiles(deps.mediaRoot, [filePath])
        throw cause
      }
    }
    files.remove(shot.name)
    return !already
  }

  function noteAlert(shot: ShotName, fired: readonly Fired[]): Alert[] {
    if (shotNoteSaid(shot, fired)) {
      files.remove(shot.name)
      return []
    }
    const note = parseShotNote(files.read(shot.name).toString('latin1'))
    if (note === null) return (once(shot.name, 'a note this journal cannot read'), [])
    return [shotAlert(shot, note)]
  }

  return {
    look({ account, login, fired }) {
      let shots: ShotName[]
      try {
        shots = files.list().flatMap((name) => {
          const shot = parseShotName(name)
          return shot !== null && shot.login === login ? [shot] : []
        })
      } catch (cause: unknown) {
        report(cause)
        return []
      }
      if (shots.length === 0) return []

      const pictures = shots.filter((shot) => shot.file === 'picture')
      const cards = pictures.length === 0 ? new Map<string, Card>() : new Map(listTicketedCards(db, account.id).map((card) => [card.mt5_ticket, card]))
      let attached = 0
      const joins = new Map<string, number | null>()
      for (const shot of pictures) {
        const card = cards.get(shotTicket(shot))
        if (card === undefined) continue
        try {
          if (attach(card, shot, joins)) attached += 1
        } catch (cause: unknown) {
          report(cause)
        }
      }
      if (attached > 0) deps.afterWrite?.()

      return shots.filter((shot) => shot.file === 'note').flatMap((shot) => {
        try {
          return noteAlert(shot, fired)
        } catch (cause: unknown) {
          report(cause)
          return []
        }
      })
    },
  }
}

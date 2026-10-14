import type { Alert, Fired } from '../live-guard/facts.ts'
import { hasFired } from '../live-guard/facts.ts'

/**
 * **A chart picture the recorder EA took at a fill — or the note saying why there is none** (5L-C, D-546…D-548).
 *
 * The EA shoots the first open chart of the deal's symbol at M1 and at M5, into the terminal's own folder, and moves
 * each picture into `Common\Files\HamrahJournal\shots\`. Everything the journal needs is in the name:
 *
 * ```
 * <login>-<deal>-<M1|M5>-<entry|exit>.png   the picture
 * <login>-<deal>-<M1|M5>-<entry|exit>.txt   the note: no picture, and why — one line,
 *                                           v1,<no-chart|failed>,<MetaTrader error, 0 for none>,<broker time, unix>,<symbol>,end
 * ```
 *
 * - **The login is in the name** (owner's ruling in plan mode): two accounts write into one Common folder, and a deal
 *   number is unique only on its own broker. A picture is matched only within the account whose login wrote it.
 * - **The deal is the card's ticket.** A `#trade` holds `DEAL:<its opening deal>` and a `#result` `DEAL:<its closing
 *   deal>`, so the deal alone finds the card — whatever its kind; nothing here names one.
 * - A name that does not have this shape is not a shot, and is left alone.
 */
export const SHOT_FRAMES = ['M1', 'M5'] as const
export type ShotFrame = (typeof SHOT_FRAMES)[number]
export type ShotSide = 'entry' | 'exit'

export interface ShotName {
  readonly name: string
  readonly login: number
  readonly deal: number
  readonly frame: ShotFrame
  readonly side: ShotSide
  readonly file: 'picture' | 'note'
}

const NAME = /^([0-9]{1,15})-([0-9]{1,15})-(M1|M5)-(entry|exit)\.(png|txt)$/

export function parseShotName(name: string): ShotName | null {
  const match = NAME.exec(name)
  if (match === null) return null
  const [, login = '', deal = '', frame, side, extension] = match
  return {
    name, login: Number(login), deal: Number(deal), frame: frame === 'M1' ? 'M1' : 'M5', side: side === 'entry' ? 'entry' : 'exit',
    file: extension === 'png' ? 'picture' : 'note',
  }
}

/** The ticket of the card a shot belongs to. */
export const shotTicket = (shot: Pick<ShotName, 'deal'>): string => `DEAL:${String(shot.deal)}`

export interface ShotNote {
  readonly reason: 'no-chart' | 'failed'
  /** MetaTrader's `GetLastError()`, or 0 when there was none (no chart open). */
  readonly error: number
  readonly broker_time_unix: number
  readonly symbol: string
}

const SYMBOL = /^[A-Za-z0-9._#-]+$/
const WHOLE = /^[0-9]{1,12}$/

/** The note's one line, or null: a note that cannot be read is not guessed at — nor one cut short, which has no `end`. */
export function parseShotNote(text: string): ShotNote | null {
  const parts = text.replace(/[\r\n]+$/, '').split(',')
  if (parts.length !== 6) return null
  const [version, reason, error = '', time = '', symbol = '', end] = parts
  if (version !== 'v1' || end !== 'end' || (reason !== 'no-chart' && reason !== 'failed')) return null
  if (!WHOLE.test(error) || !WHOLE.test(time) || !SYMBOL.test(symbol)) return null
  return { reason, error: Number(error), broker_time_unix: Number(time), symbol }
}

/** R21's key for one picture: the deal, and the timeframe as its step — so each missing picture is said once. */
const subjectOf = (shot: Pick<ShotName, 'deal'>): string => shotTicket(shot)
const stepOf = (shot: Pick<ShotName, 'frame'>): number => (shot.frame === 'M1' ? 1 : 5)

/**
 * **R21 — a chart picture the recorder could not take at a fill** (5L-C, owner's ruling in plan mode). Level 1: a line
 * on the day view and in the log, never the phone — a picture is a convenience, not a risk. `measured` holds what the
 * sentence says, and nothing is judged from it.
 */
export function shotAlert(shot: ShotName, note: ShotNote): Alert {
  return {
    rule: 'R21', level: 1, subject: subjectOf(shot), step: stepOf(shot),
    measured: { symbol: note.symbol, frame: shot.frame, side: shot.side, reason: note.reason, error: note.error, deal: shot.deal },
  }
}

/** Whether this note's alert is already stored — then the note has been said, and may go. */
export const shotNoteSaid = (shot: ShotName, fired: readonly Fired[]): boolean => hasFired(fired, 'R21', subjectOf(shot), stepOf(shot))

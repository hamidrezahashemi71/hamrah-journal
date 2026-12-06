import { definitionFor } from '../../shared/instrument-definition.ts'
import { levelMoves, linesOfDayAndOpen } from '../../shared/level-moves/moves.ts'
import type { LevelMoveSource, LevelReading } from '../../shared/schemas/level-move.ts'
import { recorderSources, type RecorderFileEntry } from '../../shared/stops/recorder-file.ts'
import type { Db } from '../db/connection.ts'
import { listInstruments } from '../repository/instruments.ts'
import { recordLevelMoves } from '../repository/level-moves.ts'

/**
 * **The recorder's SL/TP lines, kept** (STOP-HIST-1, D-571) — one writer, called from two places: the live tick, over
 * the files it has just read for R16 (`RECORDER`), and the owner's `pnpm moves:backfill` once after 0034 (`BACKFILL`).
 *
 * Today's positions and the open ones, at the account's own instrument scale. A file with a torn line is still read
 * for the lines it holds: a move it lost shows at close as «ثبت نشده», and a move it holds is a fact either way.
 * The table stores a line once (`uq_level_move`), so reading the same files again — every change, a restart, the
 * backfill after the tick — adds nothing.
 */
export interface RecorderMovesInput {
  readonly accountId: string
  readonly login: number
  readonly entries: readonly RecorderFileEntry[]
  readonly openTickets: ReadonlySet<string>
  readonly dayStartUnix: number
}

/** What the files hold of today's and the open positions — read, not stored (the backfill's dry run). */
export function readRecorderMoves(db: Db, input: RecorderMovesInput): LevelReading[] {
  const instruments = listInstruments(db, input.accountId)
  const events = linesOfDayAndOpen(recorderSources(input.entries).events, input.dayStartUnix, input.openTickets)
  return levelMoves({ events, login: input.login, scaleOf: (symbol) => definitionFor(instruments, symbol)?.price_scale ?? null })
}

export function recordRecorderMoves(db: Db, input: RecorderMovesInput & {
  readonly source: LevelMoveSource
  readonly newId: () => string
  /** When it is stored, with his offset. */
  readonly at: string
}): { readonly readings: LevelReading[]; readonly added: number } {
  const readings = readRecorderMoves(db, input)
  const added = recordLevelMoves(db, readings.map((reading) => ({
    id: input.newId(), account_id: input.accountId, ...reading, source: input.source, recorded_at: input.at,
  })))
  return { readings, added }
}

/**
 * The tick's look: once per read of the files (`StopMoves.files().atMs`), never on a quiet tick. A failure is reported
 * and never stops the judging — the next read tries again.
 *
 * **`movesAt` is when a look last stored a move** (FIELD-1G, D-623) — `recordedAt`'s twin (`recording.ts`): the guard's
 * status carries it, and the day view re-reads when it moves, so the card's history and the feed box show a move the
 * tick kept without a reload. It moves only when a row was added: a look that stores nothing — every quiet read, every
 * re-read of the same files — leaves it, so it can never turn the 5 s status read into a 5 s re-read of the day.
 */
export function createLevelMoveLook(deps: { readonly db: Db; readonly newId: () => string; readonly afterWrite?: () => void; readonly report?: (cause: unknown) => void }) {
  let seen = ''
  let movesAt: string | null = null
  let stored = 0
  const look = (input: Omit<Parameters<typeof recordRecorderMoves>[1], 'source' | 'newId'> & { readonly readAtMs: number }): void => {
    const key = `${input.accountId}|${String(input.readAtMs)}`
    if (key === seen) return
    seen = key
    try {
      const { added } = recordRecorderMoves(deps.db, { ...input, source: 'RECORDER', newId: deps.newId })
      if (added > 0) {
        movesAt = input.at
        stored += 1
        deps.afterWrite?.()
      }
    } catch (cause: unknown) {
      ;(deps.report ?? console.error)(cause)
    }
  }
  // `writes` moves on each look that stored a move, whatever the clock says: under the simulator `input.at` is the played
  // instant, which a second store while the replay stands still leaves where it was (D-1176).
  return { look, movesAt: (): string | null => movesAt, writes: (): number => stored }
}

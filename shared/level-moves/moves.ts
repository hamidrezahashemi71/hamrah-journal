import { brokerStampIso } from '../broker-clock.ts'
import { positionSubject } from '../live-guard/facts.ts'
import type { LevelKind, LevelReading } from '../schemas/level-move.ts'
import type { RecorderEvent } from '../stops/recorder-file.ts'
import { scaledOf } from '../stops/stop-values.ts'

/**
 * **The stop and target moves a recorder's lines show** (STOP-HIST-1, D-571). Pure.
 *
 * A `POSITION` line is written on every SL/TP change and holds the pair the position has after it — never the one
 * before (D-314). So per position, in time order, each level is compared with the same level on the line before, and a
 * reading is kept when it differs. **The first line of a position is always kept**: what it is a move *from* is the
 * #trade's initial stop or target, which the timeline knows and this does not (`timeline.ts` drops it there when it only
 * restates that value).
 *
 * - Only `POSITION` lines. A `STARTUP` line is the pair seen when the EA attached, not a move at its stamp; a change
 *   made while the EA was off shows at close as the gap «ثبت نشده», never as a move at the wrong time.
 * - A level that cannot be read at the instrument's scale is skipped, and the next line is compared with the last one
 *   that could be. A symbol with no definition yields nothing: its scale would be a guess.
 * - Two readings of one line and level cannot both be kept, so the same line read twice gives the same rows — the
 *   table's `uq_level_move` then stores them once.
 */
export function levelMoves(input: {
  readonly events: readonly RecorderEvent[]
  readonly login: number
  /** The instrument's price scale, or null when the account defines no such symbol. */
  readonly scaleOf: (symbol: string) => number | null
}): LevelReading[] {
  const lines = input.events
    .filter((event) => event.type === 'POSITION' && event.account === input.login)
    .sort((a, b) => a.position - b.position || a.broker_time_msc - b.broker_time_msc)

  const found: LevelReading[] = []
  const last = new Map<string, number | null>()
  for (const line of lines) {
    const scale = input.scaleOf(line.symbol)
    if (scale === null) continue
    const position_ticket = positionSubject(line.position)
    const broker_time = brokerStampIso(Math.floor(line.broker_time_msc / 1000))
    for (const [level, text] of [['SL', line.sl], ['TP', line.tp]] as const satisfies readonly (readonly [LevelKind, string])[]) {
      const value = scaledOf(text, scale)
      if (value === 'unreadable') continue
      const key = `${position_ticket}|${level}`
      if (last.get(key) === value) continue // a key not yet seen reads undefined, never a level
      last.set(key, value)
      found.push({ position_ticket, broker_time, level, price_scale: scale, to_scaled: value })
    }
  }
  return found
}

/**
 * **The lines of the positions the brief names: today's, and those still open.** A position with any line stamped
 * from the broker day's start, or one MetaTrader holds open now — and then every line of it, yesterday's too, so its
 * first move is compared with the line before and not taken for a first reading.
 */
export function linesOfDayAndOpen(events: readonly RecorderEvent[], dayStartUnix: number, openTickets: ReadonlySet<string>): RecorderEvent[] {
  const wanted = new Set(events.filter((event) => event.broker_time_msc >= dayStartUnix * 1000).map((event) => positionSubject(event.position)))
  for (const ticket of openTickets) wanted.add(ticket)
  return events.filter((event) => wanted.has(positionSubject(event.position)))
}

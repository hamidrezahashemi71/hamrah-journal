import { sessionsAt, type SessionId, type SessionState } from '../../../shared/sessions/sessions.ts'
import { localDay } from '../../../shared/time.ts'
import { isMarketClosedDay } from '../../../shared/market-closed.ts'

const DAY_MS = 24 * 60 * 60_000

const pad = (value: number): string => String(value).padStart(2, '0')

/** One session's line as both views draw it: its state, and — upcoming — his local start time, with a weekday when far. */
export interface SessionLine {
  readonly session: SessionState
  readonly note: string | null
  /** `HH:MM` on his own clock; null for an active session. */
  readonly startsAt: string | null
  /** 0 (Sunday) … 6, on his own clock — only for a start more than a day away (Friday night's Monday). */
  readonly startsOn: number | null
}

/**
 * **The sessions at an instant, for his screen** (FIELD-3, D-634, D-636). `closed` is the strip's own broker-calendar rule
 * (`isMarketClosedDay`, D-631) on his local day: the box and the grey tab always agree. The instant and the notes are
 * arguments; local getters turn a start into his clock time.
 */
export function sessionLines(nowMs: number, notes: ReadonlyMap<SessionId, string>): { readonly closed: boolean; readonly lines: readonly SessionLine[] } {
  const closed = isMarketClosedDay(localDay(new Date(nowMs)))
  const lines = sessionsAt(nowMs).map((session): SessionLine => {
    const note = notes.get(session.id) ?? null
    if (session.startsAt === null) return { session, note, startsAt: null, startsOn: null }
    const start = new Date(session.startsAt)
    return {
      session,
      note,
      startsAt: `${pad(start.getHours())}:${pad(start.getMinutes())}`,
      startsOn: session.startsAt - nowMs > DAY_MS ? start.getDay() : null,
    }
  })
  return { closed, lines }
}

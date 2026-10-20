import { instantOf, zoneClock } from './zone-clock.ts'

/**
 * **The trading sessions, and where each stands at an instant** (FIELD-3, D-634).
 *
 * The one registry of sessions: the settings rows, the notes' zod enum and SQL `CHECK`, and both views read
 * `SESSIONS` / `SESSION_IDS`, and nothing else names a session. Each is the exchange's own hours in its own zone, so
 * DST is the zone's business (`zone-clock.ts`), never a table of UTC hours here.
 *
 * Pure: the instant is an argument. The client's minute tick (`useMinuteNow`) is the only clock that feeds it.
 */

export const SESSIONS = [
  { id: 'sydney', zone: 'Australia/Sydney', startH: 7, endH: 16 },
  { id: 'tokyo', zone: 'Asia/Tokyo', startH: 9, endH: 18 },
  { id: 'london', zone: 'Europe/London', startH: 8, endH: 17 },
  { id: 'new_york', zone: 'America/New_York', startH: 8, endH: 17 },
  { id: 'london_new_york', zone: 'Europe/London', startH: 13, endH: 17 },
] as const

export type SessionId = (typeof SESSIONS)[number]['id']

export const SESSION_IDS = SESSIONS.map((session) => session.id) as unknown as readonly [SessionId, ...SessionId[]]

export type SessionState =
  | { readonly id: SessionId; readonly state: 'active'; readonly endsInMin: number; readonly startsAt: null }
  | { readonly id: SessionId; readonly state: 'past' | 'upcoming'; readonly endsInMin: null; readonly startsAt: number }

type Session = (typeof SESSIONS)[number]

const MINUTE_MS = 60_000

/** Monday to Friday, by the calendar date alone. */
function isTradingDate(y: number, m: number, d: number): boolean {
  const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay()
  return weekday >= 1 && weekday <= 5
}

/** The next start strictly after `nowMs`, on the zone's next trading date — a week is the farthest it can be. */
function nextStart(session: Session, y: number, m: number, d: number, nowMs: number): number {
  for (let ahead = 0; ahead <= 7; ahead += 1) {
    const date = new Date(Date.UTC(y, m - 1, d + ahead))
    const [yy, mm, dd] = [date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate()]
    if (!isTradingDate(yy, mm, dd)) continue
    const start = instantOf(session.zone, yy, mm, dd, session.startH)
    if (start > nowMs) return start
  }
  throw new Error(`sessions: no start within a week for ${session.id}`)
}

/**
 * One session at one instant, on the zone's own calendar date: inside today's window it is **active**, with the
 * minutes left rounded *up* (59.5 s left is «1 د»; at the end itself it is past, so an active line never shows 0);
 * after it, **past**; before it, **upcoming**. A zone-local Saturday or Sunday has no window, so on Friday night
 * Sydney's next start is Monday's.
 */
export function sessionAt(session: Session, nowMs: number): SessionState {
  const local = zoneClock(session.zone, nowMs)
  if (isTradingDate(local.y, local.m, local.d)) {
    const start = instantOf(session.zone, local.y, local.m, local.d, session.startH)
    const end = instantOf(session.zone, local.y, local.m, local.d, session.endH)
    if (nowMs >= start && nowMs < end) {
      return { id: session.id, state: 'active', endsInMin: Math.ceil((end - nowMs) / MINUTE_MS), startsAt: null }
    }
    if (nowMs < start) return { id: session.id, state: 'upcoming', endsInMin: null, startsAt: start }
  }
  const startsAt = nextStart(session, local.y, local.m, local.d, nowMs)
  const endedToday = isTradingDate(local.y, local.m, local.d)
  return { id: session.id, state: endedToday ? 'past' : 'upcoming', endsInMin: null, startsAt }
}

/** Every session at one instant, in the registry's order. */
export function sessionsAt(nowUtcMs: number): readonly SessionState[] {
  return SESSIONS.map((session) => sessionAt(session, nowUtcMs))
}

/** A countdown's parts: 137 minutes is `{ h: 2, m: 17 }`. */
export function countdownParts(minutes: number): { readonly h: number; readonly m: number } {
  return { h: Math.floor(minutes / 60), m: minutes % 60 }
}

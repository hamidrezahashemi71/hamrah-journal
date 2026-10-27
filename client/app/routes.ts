import { monthHash } from '../../shared/routes-hash.ts'
import { LocalDaySchema } from '../../shared/schemas/primitives.ts'
import { isMonth, monthOf } from '../features/journal/month.ts'

/**
 * Route parsing, pure.
 *
 * Hash routing rather than the History API: a local-only app is opened from a file or a dev
 * server with no route-aware web server behind it, so `#/accounts/x` reloads correctly where
 * `/accounts/x` would 404. There is no server to configure a fallback on.
 *
 * This stays deliberately small. If it ever grows a `<Link>` component, nested routes or a loader
 * pattern, that is this becoming React Router badly — and the right move then is to take the
 * dependency instead of finishing the impression. (The sidebar's current item, UX-1, is not route
 * matching: `sidebar/sectionOf.ts` is a total map over the route *names* this file produces, D-367.)
 */

export type Route =
  | { name: 'accounts' }
  /** Backup and restore, on a page of their own since UX-3 (item 4, D-437) — they were a panel under the accounts. */
  | { name: 'backups' }
  /** The two lists he keeps himself — setups and AI sources (SET-1, D-505). */
  | { name: 'settings' }
  /** The accounts he archived, and the way back for each (UX-1 item 4, D-366). */
  | { name: 'archived' }
  | { name: 'month'; accountId: string; month: string; day: string | null }
  /**
   * The simulator's played day with its date hidden (SIM-3d, D-759), before its day is known — the page's clock has not
   * loaded — or after the veil was lifted. `#/accounts/:id/played`; never produced on his journal's page.
   */
  | { name: 'played'; accountId: string }
  /** What the MetaTrader terminal holds, read-only (day 16). Nothing links here yet. */
  | { name: 'terminal' }
  | { name: 'unknown' }

/**
 * `#/accounts` · `#/accounts/:id/:month` · `#/accounts/:id/:month?day=YYYY-MM-DD` · `#/terminal` · `#/archived` ·
 * `#/backups` · `#/settings`
 *
 * Anything malformed resolves to `unknown` rather than throwing: a hand-edited URL should land
 * on a "not found" screen, not a blank page with an exception behind it.
 */
/**
 * **A hidden date's veil** (SIM-3d, D-759): null on his journal and on a day played openly; otherwise the played day —
 * null while the simulator's clock has not loaded. `client/features/sim/dateVeil.ts` says which; this file only obeys.
 */
export type DateVeil = { readonly day: string | null } | null

/** The address's token for the veiled day: a word, never a date. */
export const PLAYED_SEGMENT = 'played'

export function parseRoute(hash: string, veil: DateVeil = null): Route {
  const withoutPrefix = hash.replace(/^#\/?/, '')
  const [path = '', query = ''] = withoutPrefix.split('?')
  const segments = path.split('/').filter((segment) => segment !== '')

  if (segments.length === 0) return { name: 'accounts' }
  if (segments[0] === 'terminal') return segments.length === 1 ? { name: 'terminal' } : { name: 'unknown' }
  if (segments[0] === 'archived') return segments.length === 1 ? { name: 'archived' } : { name: 'unknown' }
  if (segments[0] === 'backups') return segments.length === 1 ? { name: 'backups' } : { name: 'unknown' }
  if (segments[0] === 'settings') return segments.length === 1 ? { name: 'settings' } : { name: 'unknown' }
  if (segments[0] !== 'accounts') return { name: 'unknown' }
  if (segments.length === 1) return { name: 'accounts' }

  const [, accountId, month] = segments
  if (segments.length !== 3 || accountId === undefined || month === undefined) {
    return { name: 'unknown' }
  }
  // The veiled day (D-759): its date comes from the veil, never from the address.
  if (month === PLAYED_SEGMENT) {
    const played = veil?.day ?? null
    return played === null ? { name: 'played', accountId } : { name: 'month', accountId, month: monthOf(played), day: played }
  }
  if (!isMonth(month)) return { name: 'unknown' }

  const requestedDay = new URLSearchParams(query).get('day')

  // Two things have to be true. The day must be a REAL date — `LocalDaySchema` is the shared,
  // calendar-aware check that already rejects 2026-09-31, rather than a shape regex that would
  // wave it through. And it must belong to the month on screen, or it would highlight a tab that
  // is not rendered.
  const day =
    requestedDay !== null &&
    LocalDaySchema.safeParse(requestedDay).success &&
    requestedDay.startsWith(`${month}-`)
      ? requestedDay
      : null

  return { name: 'month', accountId, month, day }
}

/** The inverse: build a hash for a route. The only place URLs are assembled — a day's through `shared/routes-hash.ts`, which a reminder's message uses too. */
export function routeToHash(route: Route, veil: DateVeil = null): string {
  // Under a veil every day of the journal is written as the one played day: no date reaches the address, and a move to
  // another day — an arrow, a plan's day — lands back on it. The calendar is off by this one line (D-759).
  if (route.name === 'played' || (route.name === 'month' && veil !== null)) return `#/accounts/${route.accountId}/${PLAYED_SEGMENT}`
  if (route.name === 'month') return monthHash(route.accountId, route.month, route.day)
  if (route.name === 'terminal') return '#/terminal'
  if (route.name === 'archived') return '#/archived'
  if (route.name === 'backups') return '#/backups'
  if (route.name === 'settings') return '#/settings'
  return '#/accounts'
}

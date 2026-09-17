import { LocalDaySchema } from '../../shared/schemas/primitives.ts'
import { isMonth } from '../features/journal/month.ts'

/**
 * Route parsing, pure.
 *
 * Hash routing rather than the History API: a local-only app is opened from a file or a dev
 * server with no route-aware web server behind it, so `#/accounts/x` reloads correctly where
 * `/accounts/x` would 404. There is no server to configure a fallback on.
 *
 * This stays deliberately small. If it ever grows a `<Link>` component, active-route matching or
 * a loader pattern, that is this becoming React Router badly — and the right move then is to take
 * the dependency instead of finishing the impression.
 */

export type Route =
  | { name: 'accounts' }
  | { name: 'month'; accountId: string; month: string; day: string | null }
  /** What the MetaTrader terminal holds, read-only (day 16). Nothing links here yet. */
  | { name: 'terminal' }
  | { name: 'unknown' }

/**
 * `#/accounts` · `#/accounts/:id/:month` · `#/accounts/:id/:month?day=YYYY-MM-DD` · `#/terminal`
 *
 * Anything malformed resolves to `unknown` rather than throwing: a hand-edited URL should land
 * on a "not found" screen, not a blank page with an exception behind it.
 */
export function parseRoute(hash: string): Route {
  const withoutPrefix = hash.replace(/^#\/?/, '')
  const [path = '', query = ''] = withoutPrefix.split('?')
  const segments = path.split('/').filter((segment) => segment !== '')

  if (segments.length === 0) return { name: 'accounts' }
  if (segments[0] === 'terminal') return segments.length === 1 ? { name: 'terminal' } : { name: 'unknown' }
  if (segments[0] !== 'accounts') return { name: 'unknown' }
  if (segments.length === 1) return { name: 'accounts' }

  const [, accountId, month] = segments
  if (segments.length !== 3 || accountId === undefined || month === undefined) {
    return { name: 'unknown' }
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

/** The inverse: build a hash for a route. The only place URLs are assembled. */
export function routeToHash(route: Route): string {
  if (route.name === 'month') {
    const suffix = route.day === null ? '' : `?day=${route.day}`
    return `#/accounts/${route.accountId}/${route.month}${suffix}`
  }
  if (route.name === 'terminal') return '#/terminal'
  return '#/accounts'
}

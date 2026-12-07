import { monthHash } from '../../shared/routes-hash.ts'
import { LocalDaySchema } from '../../shared/schemas/primitives.ts'
import { isMonth, monthOf } from '../features/journal/month.ts'
import { DEFAULT_CATEGORY, isCategory, type CategoryId } from '../features/settings/categories.ts'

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
  /**
   * **Settings, by category** (UX-6B, D-819) — and the account its blocks are about, when the address names one.
   * Backup and restore are its «پشتیبان» since UX-6B; `#/backups` (UX-3's own page, D-437) still lands there.
   */
  | { name: 'settings'; category: CategoryId; accountId: string | null }
  /** The accounts he archived, and the way back for each (UX-1 item 4, D-366). */
  | { name: 'archived' }
  /**
   * A day of an account's journal. `card` (SEARCH-1 commit 4, D-1178): the card it opens on — gone to once its day is
   * drawn (`GoToCardScope`), then dropped from the address; the key is absent on every other way in.
   */
  | { name: 'month'; accountId: string; month: string; day: string | null; card?: string }
  /**
   * The simulator's played day with its date hidden (SIM-3d, D-759), before its day is known — the page's clock has not
   * loaded — or after the veil was lifted. `#/accounts/:id/played`; never produced on his journal's page.
   */
  | { name: 'played'; accountId: string }
  /**
   * «آیا همه‌چیز وصل است؟» — the MetaTrader checklist (TERM-1). `accountId`: the account it was opened for, so a terminal
   * on another names both; `row`: the row it opens on — the root-cause line's button opens it on the instruments.
   */
  | { name: 'terminal'; accountId: string | null; row: 'instruments' | null }
  /** «آمار» — the statistics page (STATS-1A, D-893), of one account: the one the address names, else the sidebar's. */
  | { name: 'stats'; accountId: string | null }
  /**
   * «تکمیل داده‌ها» — the cards of a range with no play, one press each (PLAYS-1B, D-996), of one account; reached from
   * «آمار», so its range when the link carries one — a day the calendar does not hold is no day.
   */
  | { name: 'complete'; accountId: string | null; from: string | null; to: string | null }
  /**
   * «درس‌ها» — the lesson library (MENTOR-1A, D-918): the journal's, one for every account, so no account in the address.
   * `lesson` (D-1178): the row it opens on, flashed once, then dropped from the address.
   */
  | { name: 'lessons'; lesson?: string }
  /**
   * «جست‌وجو» — one search of the journal (SEARCH-1, D-1177): a page, never a modal (D1). `q` is what he typed, as the
   * address holds it — the settled query, so Back returns to the results; no account in the address is the one the
   * journal is on (`App.tsx`'s `rulesAccount`).
   */
  | { name: 'search'; accountId: string | null; q: string }
  /**
   * **The icon gallery — the development app only** (ICON-1, D-1049): `#/dev/icons`, parsed only when `dev` is true
   * (`useRoute` passes `import.meta.env.DEV`); in his journal's build the address is `unknown`.
   */
  | { name: 'dev-icons' }
  | { name: 'unknown' }

/**
 * `#/accounts` · `#/accounts/:id/:month` · `#/accounts/:id/:month?day=YYYY-MM-DD[&card=:id]` · `#/terminal` · `#/archived` ·
 * `#/settings` · `#/settings/:category` · `#/settings/:category?account=:id` · `#/backups` (= `#/settings/backup`) ·
 * `#/stats?account=:id` · `#/complete?account=:id&from=YYYY-MM-DD&to=YYYY-MM-DD` · `#/lessons[?lesson=:id]` · `#/search?account=:id&q=…`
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

export function parseRoute(hash: string, veil: DateVeil = null, dev = false): Route {
  const withoutPrefix = hash.replace(/^#\/?/, '')
  const [path = '', query = ''] = withoutPrefix.split('?')
  const segments = path.split('/').filter((segment) => segment !== '')

  if (segments.length === 0) return { name: 'accounts' }
  if (segments[0] === 'terminal') return segments.length === 1 ? terminalRoute(new URLSearchParams(query)) : { name: 'unknown' }
  if (segments[0] === 'archived') return segments.length === 1 ? { name: 'archived' } : { name: 'unknown' }
  if (segments[0] === 'lessons') return segments.length === 1 ? lessonsRoute(new URLSearchParams(query)) : { name: 'unknown' }
  if (segments[0] === 'dev') return dev && segments.length === 2 && segments[1] === 'icons' ? { name: 'dev-icons' } : { name: 'unknown' }
  if (segments[0] === 'stats') return segments.length === 1 ? { name: 'stats', accountId: accountParam(new URLSearchParams(query)) } : { name: 'unknown' }
  if (segments[0] === 'complete') return segments.length === 1 ? completeRoute(new URLSearchParams(query)) : { name: 'unknown' }
  if (segments[0] === 'search') return segments.length === 1 ? searchRoute(new URLSearchParams(query)) : { name: 'unknown' }
  if (segments[0] === 'backups') return segments.length === 1 ? { name: 'settings', category: 'backup', accountId: null } : { name: 'unknown' }
  if (segments[0] === 'settings') {
    const category = segments[1] ?? DEFAULT_CATEGORY
    if (segments.length > 2 || !isCategory(category)) return { name: 'unknown' }
    const accountId = new URLSearchParams(query).get('account')
    return { name: 'settings', category, accountId: accountId === null || accountId === '' ? null : accountId }
  }
  if (segments[0] !== 'accounts') return { name: 'unknown' }
  if (segments.length === 1) return { name: 'accounts' }

  const [, accountId, month] = segments
  if (segments.length !== 3 || accountId === undefined || month === undefined) {
    return { name: 'unknown' }
  }
  // The veiled day (D-759): its date comes from the veil, never from the address.
  if (month === PLAYED_SEGMENT) {
    const played = veil?.day ?? null
    return played === null ? { name: 'played', accountId } : withCard({ name: 'month', accountId, month: monthOf(played), day: played }, new URLSearchParams(query))
  }
  if (!isMonth(month)) return { name: 'unknown' }

  const params = new URLSearchParams(query)
  const requestedDay = params.get('day')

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

  return withCard({ name: 'month', accountId, month, day }, params)
}

/** The inverse: build a hash for a route. The only place URLs are assembled — a day's through `shared/routes-hash.ts`, which a reminder's message uses too. */
export function routeToHash(route: Route, veil: DateVeil = null): string {
  // Under a veil every day of the journal is written as the one played day: no date reaches the address, and a move to
  // another day — an arrow, a plan's day — lands back on it. The calendar is off by this one line (D-759).
  if (route.name === 'played' || (route.name === 'month' && veil !== null)) return playedHash(route)
  if (route.name === 'month') return monthHash(route.accountId, route.month, route.day, route.card ?? null)
  if (route.name === 'terminal') return terminalHash(route)
  if (route.name === 'archived') return '#/archived'
  if (route.name === 'lessons') return route.lesson === undefined ? '#/lessons' : `#/lessons?lesson=${encodeURIComponent(route.lesson)}`
  if (route.name === 'dev-icons') return '#/dev/icons'
  if (route.name === 'stats') return route.accountId === null ? '#/stats' : `#/stats?account=${encodeURIComponent(route.accountId)}`
  if (route.name === 'complete') return completeHash(route)
  if (route.name === 'search') return searchHash(route)
  if (route.name === 'settings') return `#/settings/${route.category}${route.accountId === null ? '' : `?account=${encodeURIComponent(route.accountId)}`}`
  return '#/accounts'
}

/** `?account=` — empty or absent is none. */
function accountParam(query: URLSearchParams): string | null {
  return param(query, 'account')
}

/** One parameter of the address; empty or absent is none. */
function param(query: URLSearchParams, name: string): string | null {
  const value = query.get(name)
  return value === null || value === '' ? null : value
}

/** A day's `card=` (D-1178), kept only when the address names one — so every other day's route is as it was. */
function withCard(route: Extract<Route, { name: 'month' }>, query: URLSearchParams): Route {
  const card = param(query, 'card')
  return card === null ? route : { ...route, card }
}

/** The played day's address (D-759) — with its card, so a search's row lands on it and no date reaches the address. */
function playedHash(route: Extract<Route, { name: 'played' | 'month' }>): string {
  const card = route.name === 'month' && route.card !== undefined ? `?card=${encodeURIComponent(route.card)}` : ''
  return `#/accounts/${route.accountId}/${PLAYED_SEGMENT}${card}`
}

/** `#/lessons?lesson=:id` — the row «درس‌ها» opens on (D-1178); the key is absent when the address names none. */
function lessonsRoute(query: URLSearchParams): Route {
  const lesson = param(query, 'lesson')
  return lesson === null ? { name: 'lessons' } : { name: 'lessons', lesson }
}

/** `#/complete?account=:id&from=…&to=…` — each part only when it is there; a day that is not a real date is none. */
function completeRoute(query: URLSearchParams): Route {
  const day = (name: string): string | null => {
    const value = query.get(name)
    return value !== null && LocalDaySchema.safeParse(value).success ? value : null
  }
  return { name: 'complete', accountId: accountParam(query), from: day('from'), to: day('to') }
}

function completeHash(route: Extract<Route, { name: 'complete' }>): string {
  const query = new URLSearchParams()
  if (route.accountId !== null) query.set('account', route.accountId)
  if (route.from !== null) query.set('from', route.from)
  if (route.to !== null) query.set('to', route.to)
  const text = query.toString()
  return text === '' ? '#/complete' : `#/complete?${text}`
}

/** `#/search?account=:id&q=…` — the words as typed (encoded by `URLSearchParams`, so «#» and spaces survive); absent is none. */
function searchRoute(query: URLSearchParams): Route {
  return { name: 'search', accountId: accountParam(query), q: query.get('q') ?? '' }
}

function searchHash(route: Extract<Route, { name: 'search' }>): string {
  const query = new URLSearchParams()
  if (route.accountId !== null) query.set('account', route.accountId)
  if (route.q !== '') query.set('q', route.q)
  const text = query.toString()
  return text === '' ? '#/search' : `#/search?${text}`
}

/** `#/terminal?account=:id&row=instruments` — each part only when it is there; any other `row` is no row. */
function terminalRoute(query: URLSearchParams): Route {
  const accountId = query.get('account')
  return { name: 'terminal', accountId: accountId === null || accountId === '' ? null : accountId, row: query.get('row') === 'instruments' ? 'instruments' : null }
}

function terminalHash(route: Extract<Route, { name: 'terminal' }>): string {
  const query = new URLSearchParams()
  if (route.accountId !== null) query.set('account', route.accountId)
  if (route.row !== null) query.set('row', route.row)
  const text = query.toString()
  return text === '' ? '#/terminal' : `#/terminal?${text}`
}

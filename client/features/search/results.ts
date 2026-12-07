import type { CardKindId } from '../../../shared/card-kinds/types.ts'
import type { SearchAnswer, SearchGroup, SearchItem, SearchMark, SearchSource } from '../../../shared/schemas/search.ts'
import { routeToHash, type DateVeil, type Route } from '../../app/routes.ts'
import { monthOf } from '../journal/index.ts'

/**
 * **«جست‌وجو»'s pure part** (SEARCH-1 commit 3, D4 · D9 · D10; D-1177) — what the page draws and where a row goes, with no
 * React and no DOM, so `results.test.ts` reads every rule. Nothing here compares a card kind (rule 7): a group's kind is
 * only ever handed to the registry's names.
 */

/** The account searched and its today — the played day under the simulator's veil, which `localDay()` is there (D-735). */
export interface LandingPlace {
  readonly accountId: string
  readonly today: string
}

const dayRoute = (accountId: string, day: string): Extract<Route, { name: 'month' }> => ({ name: 'month', accountId, month: monthOf(day), day })

/**
 * **Where a press on a row lands** (D4), by the row's source — the one table: a card on its day, opened on it (`card=`,
 * gone to once — D-1178); a review on its day; an open task on today, where the waiting list and the header's strip draw
 * it; a lesson on «درس‌ها», its row flashed (`lesson=`); a play in Settings → «ژورنال», whose first block is the plays.
 */
const LANDING: Readonly<Record<SearchSource, (item: SearchItem, place: LandingPlace) => Route>> = {
  card: (item, place) => ({ ...dayRoute(place.accountId, item.day ?? place.today), card: item.id }),
  review: (item, place) => dayRoute(place.accountId, item.day ?? place.today),
  wait: (_item, place) => dayRoute(place.accountId, place.today),
  lesson: (item) => ({ name: 'lessons', lesson: item.id }),
  play: (_item, place) => ({ name: 'settings', category: 'journal', accountId: place.accountId }),
}

/** **The one function giving a row its address** (scope-warden's cut 11): never computed in the row and the page apart. */
export function landingOf(of: SearchSource, item: SearchItem, place: LandingPlace): Route {
  return LANDING[of](item, place)
}

/** A row's `href`, by the router's own writer — under the simulator's veil a day is written as the played one (D-759). */
export function hrefOf(of: SearchSource, item: SearchItem, place: LandingPlace, veil: DateVeil): string {
  return routeToHash(landingOf(of, item, place), veil)
}

/**
 * **The answer to draw** — the one for the words in the address, compared trimmed: the answer echoes `q` trimmed, so a
 * typed «gold » must not drop «gold»'s answer (data-integrity-reviewer, D-1175). While the next answer is being read, the
 * last stays drawn rather than flashing away; once nothing is being read, an answer to other words is not drawn.
 */
export function shownAnswer(answer: SearchAnswer | null, query: string, reading: boolean): SearchAnswer | null {
  if (answer === null) return null
  return answer.q === query.trim() || reading ? answer : null
}

/**
 * **A group's heading**: a card group's kind by the registry's name (`useKindName`, handed in — rule 7), any other by the
 * page's own word for its source.
 */
export function groupNameOf(
  group: Pick<SearchGroup, 'of' | 'kind'>,
  kindName: (id: CardKindId) => string,
  names: Readonly<Record<Exclude<SearchSource, 'card'>, string>>,
): string {
  if (group.of !== 'card') return names[group.of]
  const id = group.kind // a card group always carries its kind; the null is the schema's, for the other sources
  return id === null ? '' : kindName(id)
}

/** How many were found — each group's total, not only the first 30 drawn. */
export const foundCount = (groups: readonly SearchGroup[]): number => groups.reduce((sum, group) => sum + group.total, 0)

/** A piece of a snippet, marked where a term matched (D11). */
export interface Run {
  readonly text: string
  readonly marked: boolean
}

/** The snippet cut at its marks — sorted, disjoint `[start, end)` in UTF-16 units, as the server sends them (D12). */
export function runsOf(text: string, marks: readonly SearchMark[]): Run[] {
  const runs: Run[] = []
  let at = 0
  for (const { start, end } of marks) {
    if (start > at) runs.push({ text: text.slice(at, start), marked: false })
    runs.push({ text: text.slice(start, end), marked: true })
    at = end
  }
  if (at < text.length) runs.push({ text: text.slice(at), marked: false })
  return runs
}

/** The field, as a place the arrows step to and from. */
export const FIELD = -1

/**
 * **↑ / ↓ through the rows, across the groups** (D9): ↓ from the field enters the first row, ↓ on the last stays there,
 * ↑ on the first goes back to the field. `rows`: how many are drawn.
 */
export function stepOf(at: number, rows: number, key: 'ArrowUp' | 'ArrowDown'): number {
  if (rows === 0) return FIELD
  return key === 'ArrowDown' ? Math.min(at + 1, rows - 1) : Math.max(at - 1, FIELD)
}

/** The state a row says in words (law 1): a lesson not active, a retired play — nothing for an active or stateless one. */
export type StateWord = 'DRAFT' | 'ARCHIVED' | 'RETIRED' | null

export const stateWordOf = (item: Pick<SearchItem, 'state'>): StateWord => (item.state === 'ACTIVE' ? null : item.state)

/**
 * **A row's date** (UX rule 6: Gregorian and Jalali together): the day, or under the simulator's veil the played day's
 * word in place of every date (D6) — a lesson, a task and a play carry none.
 */
export type RowDate = { readonly day: string } | 'played' | null

export function rowDateOf(item: Pick<SearchItem, 'day'>, veil: DateVeil): RowDate {
  if (item.day === null) return null
  return veil === null ? { day: item.day } : 'played'
}

import type { Route } from '../routes.ts'

/**
 * **Which sidebar item the page on screen belongs to** (UX-1 item 4, D-367) — `aria-current="page"` on it.
 *
 * `routes.ts` warns that active-route matching is React Router arriving badly. This is not URL matching: it is a total
 * function over the nine route names the parser already produced, and the compiler holds it total — a tenth route
 * cannot be added without answering here (the eighth, `played`, is the simulator's veiled day: the journal, SIM-3d;
 * the ninth, `stats`, STATS-1A's page; the tenth, `lessons`, MENTOR-1A's; the eleventh, `complete`, PLAYS-1B's «تکمیل
 * داده‌ها» — reached from «آمار» and marked as it, with no item of its own). The threshold for taking the dependency moves
 * to nested routes or loaders.
 */
export type Section = 'journal' | 'accounts' | 'terminal' | 'stats' | 'lessons' | 'backups' | 'settings' | null

const SECTION: Readonly<Record<Exclude<Route['name'], 'settings'>, Section>> = {
  month: 'journal',
  played: 'journal',
  accounts: 'accounts',
  // The archived accounts are reached from «حساب‌ها»' bar, no longer the sidebar's own item (UX-11 item 25, D-1069).
  archived: 'accounts',
  terminal: 'terminal',
  stats: 'stats',
  complete: 'stats',
  lessons: 'lessons',
  // The development app's icon gallery (ICON-1): no sidebar item names it.
  'dev-icons': null,
  // The twelfth, «جست‌وجو» (SEARCH-1, D-1177): reached from the top bar's magnifier and Ctrl+K, no rail item of its own.
  search: null,
  unknown: null,
}

/** Settings' «پشتیبان» is the sidebar's «پشتیبان» item (UX-6B): backups kept their own way in. */
export function sectionOf(route: Route): Section {
  if (route.name === 'settings') return route.category === 'backup' ? 'backups' : 'settings'
  return SECTION[route.name]
}

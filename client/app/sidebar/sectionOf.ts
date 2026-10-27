import type { Route } from '../routes.ts'

/**
 * **Which sidebar item the page on screen belongs to** (UX-1 item 4, D-367) — `aria-current="page"` on it.
 *
 * `routes.ts` warns that active-route matching is React Router arriving badly. This is not URL matching: it is a total
 * function over the eight route names the parser already produced, and the compiler holds it total — a ninth route
 * cannot be added without answering here (the eighth, `played`, is the simulator's veiled day: the journal, SIM-3d). The threshold for taking the dependency moves to nested routes or loaders.
 */
export type Section = 'journal' | 'accounts' | 'archived' | 'terminal' | 'backups' | 'settings' | null

const SECTION: Readonly<Record<Route['name'], Section>> = {
  month: 'journal',
  played: 'journal',
  accounts: 'accounts',
  archived: 'archived',
  terminal: 'terminal',
  backups: 'backups',
  settings: 'settings',
  unknown: null,
}

export function sectionOf(route: Route): Section {
  return SECTION[route.name]
}

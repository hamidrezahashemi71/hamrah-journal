import type { Hono } from 'hono'

import type { Db } from '../db/connection.ts'
import { DEFAULT_DATA_ROOT, servedJournalRootsHere } from '../db/paths.ts'
import type { CalendarSource } from '../live/calendar-source.ts'
import { createAppLanguageStore } from '../live/app-language.ts'
import type { GuardListener } from '../live/guard-listener.ts'
import type { Instance } from '../sim/instance.ts'
import { createOhlcBarsSource } from '../terminal/bars-source.ts'
import { createQuoteSource } from '../terminal/quote-source.ts'
import { planDoorRoutes } from './door-routes.ts'
import { inboxRoutes } from './inbox-routes.ts'
import { createScanListener } from './listener.ts'
import { SCAN_PATH, scanRoutes } from './routes.ts'

/**
 * **The `scan` module's one door: «تصویر بازار» and «پلن از چت»'s switches mounted** (SCAN-1 commit 4, D-1194) — the only place its routes and its
 * listener are registered; the composition (`server/start/journal.ts`) imports this file and no other of the module, and
 * puts the listener among the guard's (`LiveGuardWiring.listeners`) — the server's one core→module edge (Q2 = A).
 *
 * Its MetaTrader reads go through the connector's existing readers with short bounds (a quote 2 s, the bars 3 s): three
 * small reads a minute, after the guard's tick, never in front of it. No new fetch site, no timer. In the simulator's
 * journal the routes answer and write the row, and the listener writes nothing (§6).
 */
export interface ScanWiring {
  readonly app: Hono
  readonly db: Db
  readonly dataRoot: string
  readonly exportRoot: string
  readonly connectorUrl: string
  readonly calendar: CalendarSource
  readonly instance: Instance
}

const QUOTE_BOUND_MS = 2_000
const BARS_BOUND_MS = 3_000

export function mountScan({ app, db, dataRoot, exportRoot, connectorUrl, calendar, instance }: ScanWiring): { readonly listener: GuardListener } {
  // Every journal folder a snapshot is never written into: this one's, the default's, and the one his live checkout serves.
  const journalRoots = [dataRoot, DEFAULT_DATA_ROOT, ...servedJournalRootsHere()]
  app.route(SCAN_PATH, scanRoutes({ db, exportRoot, journalRoots, now: () => new Date(), sim: instance === 'SIM' }))
  app.route(SCAN_PATH, planDoorRoutes({ db, exportRoot, journalRoots, now: () => new Date(), sim: instance === 'SIM' }))
  app.route(SCAN_PATH, inboxRoutes({ db, exportRoot, journalRoots, now: () => new Date(), sim: instance === 'SIM' }))
  const listener = createScanListener({
    db, exportRoot, journalRoots, calendar, sim: instance === 'SIM',
    quotes: createQuoteSource(connectorUrl, undefined, QUOTE_BOUND_MS), bars: createOhlcBarsSource(connectorUrl, undefined, BARS_BOUND_MS),
    // A store of its own each time: the page's writes go through another, and a store keeps what it first read.
    language: () => createAppLanguageStore(dataRoot).read(),
    clock: () => Date.now(), report: (cause) => { console.error('scan: a look failed —', cause) }, log: (line) => { console.log(line) },
  })
  return { listener }
}

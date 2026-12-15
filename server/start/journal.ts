import type { Hono } from 'hono'

import { createDailyBackup } from '../backup/daily.ts'
import type { BuildIdentity } from '../build-id.ts'
import type { Db } from '../db/connection.ts'
import { createApp } from '../http/app.ts'
import { API_PREFIXES, serveClient } from '../http/client.ts'
import { mountReview } from '../http/review-mount.ts'
import { mountTerminal } from '../http/terminal.ts'
import { createCalendarSource } from '../live/calendar-source.ts'
import { mountLiveGuard, type LiveGuardWiring, type LoopArmed } from '../live/mount.ts'
import { createNotifyFiles, notifyFolder } from '../live/notify-files.ts'
import { mountScan } from '../scan/index.ts'
import type { Instance } from '../sim/instance.ts'
import { alertOutputsFor, mountInstanceSide } from '../sim/instance-side.ts'
import { createBarsSource } from '../terminal/bars-source.ts'
import { createTerminalSource } from '../terminal/connector.ts'
import { createLiveSource } from '../terminal/live-source.ts'
import { createQuoteSource } from '../terminal/quote-source.ts'
import { createStopFileSource } from '../terminal/stop-files.ts'
import { createPlanChartStore } from '../plan-chart/settings-store.ts'

/**
 * **The journal itself — every route, pass and reader — composed in one call** (VERIFY-3b, D-958). Moved whole out of
 * `main.ts`, same calls in the same order, so that a start can listen before it loads this module's graph (~85 % of a
 * start's modules): `main.ts` imports it once, dynamically — in his journal right after listen, in the simulator's
 * before it (its practice account and its refusals come before anything serves, D-741).
 *
 * Nothing here waits for a request. The one loop — the guard, the executor's gates, the prep watcher, SIG-A's passes and
 * WATCH-1's `day_watch` writer — is armed by `mountLiveGuard` before this returns, and the shell hands requests to the
 * journal only once it has returned (`shell.ts`). Nothing else here starts anything: the daily backup waits for a write
 * (D-212), the connector's sources and the calendar are read when a page asks or a pass ticks, the simulator's
 * supervisor starts on his press (D-750).
 */
export interface JournalPaths {
  readonly dataRoot: string
  readonly mediaRoot: string
  readonly backupsRoot: string
  readonly secretsRoot: string
  readonly exportRoot: string
  readonly dbFile: string
}

export interface JournalDeps {
  readonly db: Db
  readonly instance: Instance
  readonly paths: JournalPaths
  /** What this process loaded, read once at its start (D-308) — `/api/health`'s, the shell's and this app's alike. */
  readonly identity: BuildIdentity
  readonly env: NodeJS.ProcessEnv
  readonly connectorUrl: string
  /** The built client this process serves (`--client`), or null when Vite serves it. */
  readonly clientRoot: string | null
  /** Where the app is opened — a reminder's Telegram link, and the dev 404's pointer. */
  readonly clientUrl: string
  /** Told the moment the loop is armed — the start trace's `loop armed` (D-958). */
  readonly onArmed?: (loop: LoopArmed) => void
  /** Only an in-process test passes one: it composes without arming a real timer (D-958). */
  readonly startLoop?: LiveGuardWiring['startLoop']
}

/** The composed journal and the loop it armed — the only thing the shell accepts (`shell.ts`). */
export interface ArmedJournal {
  readonly app: Hono
  readonly loop: LoopArmed
}

export async function composeJournal(deps: JournalDeps): Promise<ArmedJournal> {
  const { db, instance, paths, identity, env, connectorUrl, clientRoot, clientUrl } = deps
  const { dataRoot, mediaRoot, backupsRoot, secretsRoot, exportRoot, dbFile } = paths

  // The first successful write of each day backs the journal up (D-212). No timer: nothing runs until something is written.
  const dailyBackup = createDailyBackup({ db, backupsRoot, mediaRoot, now: () => new Date() })
  // `identity` read once by `main.ts`, so `/api/health` describes what THIS process loaded rather than the tree today (D-308).
  // «پلن تازه روی چارت نشان داده شود» (UX-11 item 28, D-1051): one store, read by both paths that create a plan.
  const planChart = createPlanChartStore(dataRoot)
  const app = createApp({ db, mediaRoot, dataRoot, backupsRoot, dailyBackup, identity, instance, planChart })

  /**
   * **The MetaTrader connector — optional, always** (day 16, D-241). Nothing here contacts it: the source is only read when
   * `GET /api/terminal` is asked, and it is mounted here rather than inside `createApp`, so no other route can reach it.
   * `HAMRAH_CONNECTOR_URL` points it elsewhere — the e2e run points it at a port nothing serves.
   */
  const terminal = createTerminalSource(connectorUrl)
  const stopFiles = createStopFileSource(connectorUrl)
  // The M1 bars a closed trade's excursion is read from (EXIT-PRICE part 2): asked for only after a sync or a recording wrote a close.
  const bars = createBarsSource(connectorUrl)
  // The last Bid and Ask of a symbol, for the calculator's line (PLAN-1): asked for only while that dialog is open. And one
  // open position, for a #trade card's live lines (FIELD-1B): asked for only while he has pressed «قیمت لحظه‌ای» on it.
  const instruments = mountTerminal(app, terminal, db, undefined, stopFiles, bars, createQuoteSource(connectorUrl), createLiveSource(connectorUrl), () => planChart.read().new_plan_on_chart)
  // The simulator — in SIM its practice account, clock and page (D-741, D-735); in WORK its supervisor (SIM-3, D-750) — each imported only there.
  const sim = await mountInstanceSide(app, instance, { connectorUrl, clientRoot, db, terminal, secretsRoot, dataRoot, env, instruments })

  // The live risk guard (5L-A, D-386): the one timer that reads MetaTrader; off under `HAMRAH_LIVE_GUARD=off`, as every test run sets.
  // The same timer rings the #note reminders whenever the service runs, guard or no guard (FIELD-1C, D-588).
  const newId = (): string => crypto.randomUUID()
  // The recorder's news calendar (5L-D), one reader for the alerts, the news-day marks and the day review (WRAP-2).
  const calendar = createCalendarSource({ files: createNotifyFiles(notifyFolder(env)) })
  // «تصویر بازار» (SCAN-1, D-1194): its switch's routes, and its writer among the guard's listeners — no timer of its own.
  // The server's one import of a module (Q2 = A): `server/scan/index.ts`, its door.
  const scan = mountScan({ app, db, dataRoot, exportRoot, connectorUrl, calendar, instance })
  const loop = mountLiveGuard({
    app, db, mediaRoot, dataRoot, exportRoot, secretsRoot, env, calendar, connectorUrl, terminal, bars, stops: stopFiles, newId, origin: clientUrl,
    afterWrite: () => { dailyBackup.afterWrite() }, ...alertOutputsFor(instance, env), commissionFree: instance === 'SIM', instance, instruments,
    hostNowMs: sim?.hostNowMs ?? (() => Date.now()), extraPasses: sim?.passes, startLoop: deps.startLoop, listeners: [scan.listener],
  })
  deps.onArmed?.(loop)

  // The daily review (D-541): its gate reads MetaTrader's balance, so it is mounted here, not inside `createApp` (D-241). With it, the statistics (D-898).
  mountReview(app, { source: terminal, db, dbFile, dataRoot, now: () => new Date(), newId, commit: identity.commit, mediaRoot, exportRoot, env, calendar, mode: instance, slippagePoints: sim?.slippagePoints })

  if (clientRoot !== null) serveClient(app, clientRoot, instance) // the simulator's page may be framed by his (SEC-1, D-1060)

  /**
   * In development this port serves the API and the stored screenshots — the app itself is served by Vite on another
   * port. Anyone who lands here has almost certainly followed the URL printed at the start, so say where to go rather
   * than returning a bare 404 that looks like the app is broken.
   */
  const served = [...API_PREFIXES]
  app.notFound((c) =>
    served.some((prefix) => c.req.path.startsWith(prefix)) || clientRoot !== null
      ? c.json({ error: 'not found' }, 404)
      : c.text(
          `This is the hamrah-journal API. It only serves ${served.join(' and ')}.

The app is at ${clientUrl}
`,
          404,
        ),
  )
  return { app, loop }
}

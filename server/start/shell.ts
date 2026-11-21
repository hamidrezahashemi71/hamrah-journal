import { Hono } from 'hono'

import { serveClient } from '../http/client.ts'
import { healthRoutes, type HealthRouteDeps } from '../http/health.ts'
import { localRequestGuard } from '../http/local-request.ts'
import type { ArmedJournal } from './journal.ts'

/**
 * **What answers between listen and the journal's arrival** (VERIFY-3b, D-958). A start listens once the database is open
 * and its migration policy has spoken; the journal's routes, passes and readers load right after (`journal.ts`). In that
 * window this answers:
 *
 * - **`/api/health`** — the same route, from the same deps, as `createApp` mounts (D-070, D-308): which journal, which code;
 * - **the built page** under `--client` — the same `serveClient`, so the app's files arrive while the journal loads;
 * - **the journal's request rule** (`local-request.ts`, SEC-1) in front of both, as in front of the journal;
 * - **everything else waits for the journal**, then is handed to it untouched. Never a 404, never a partial answer — and
 *   never an ungated one: a plan's send, a size, an alert can only be answered by a journal whose loop is armed, because
 *   `ready` takes nothing but an `ArmedJournal`, which only `composeJournal` makes, after `mountLiveGuard` armed it.
 *
 * From `ready` on, every request — health and page included — goes straight to the journal, so the steady state is the
 * journal's own app, as before. The journal is composed whole before it is handed over: no route is ever added to an app
 * that has already answered (Hono builds its matcher on the first request).
 */
type Fetch = (request: Request, env?: unknown) => Response | Promise<Response>

export interface Shell {
  readonly fetch: Fetch
  /** Hands over the composed journal: every waiting request goes to it, and every later one. Once. */
  ready(journal: ArmedJournal): void
}

export interface ShellDeps {
  readonly health: HealthRouteDeps
  readonly clientRoot: string | null
}

export function createShell({ health, clientRoot }: ShellDeps): Shell {
  let journal: ArmedJournal | null = null
  let arrive: (armed: ArmedJournal) => void = () => undefined
  const arrived = new Promise<ArmedJournal>((resolve) => { arrive = resolve })

  // The journal's own rule first (SEC-1, D-1059): a rebound `Host` or another site's page is refused here as there.
  const early = new Hono().use('*', localRequestGuard).route('/api/health', healthRoutes(health))
  if (clientRoot !== null) serveClient(early, clientRoot, health.instance)
  early.notFound(async (c) => (await arrived).app.fetch(c.req.raw, c.env))

  return {
    fetch: (request, env) => (journal === null ? early.fetch(request, env) : journal.app.fetch(request, env)),
    ready: (armed) => {
      if (journal !== null) throw new Error('the journal was handed to the shell twice')
      journal = armed
      arrive(armed)
    },
  }
}

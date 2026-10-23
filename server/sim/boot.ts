import type { Hono } from 'hono'

import type { Db } from '../db/connection.ts'
import type { TerminalSource } from '../terminal/connector.ts'
import { mountSim, type SimRouteDeps } from './routes.ts'
import { ensureSimAccount } from './sim-account.ts'

/**
 * **What `main.ts` does for the simulator, and only for it** — one dynamic import there, so his journal never loads
 * these modules (`routes.ts` imports the clock preload's, which refuses to load outside SIM).
 *
 * 1. Its practice account, bound to the replay's login (F2, D-741) — before anything serves, so the live guard's first
 *    poll already finds it bound. A replay that gives no account refuses the start, as every refused start: exit 1.
 * 2. Its clock and its page (D-735).
 */
export async function startSim(app: Hono, deps: SimRouteDeps & { readonly db: Db; readonly terminal: TerminalSource }): Promise<void> {
  try {
    console.log(await ensureSimAccount(deps.db, 'SIM', deps.terminal, new Date(), () => crypto.randomUUID()))
  } catch (cause: unknown) {
    console.error(`hamrah SIM refused to start: ${cause instanceof Error ? cause.message : String(cause)}`)
    deps.db.close()
    process.exit(1)
  }
  mountSim(app, deps)
}

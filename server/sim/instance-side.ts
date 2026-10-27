import type { Hono } from 'hono'

import type { JournalInstance } from '../../shared/sim/instance.ts'
import type { Db } from '../db/connection.ts'
import type { TerminalSource } from '../terminal/connector.ts'

/** Where a journal's alerts may go beyond its page — decided by which journal it is, as the rest of this (D-752). */
export { alertOutputsFor } from './alert-outputs.ts'

/**
 * **The simulator's part of a start, whichever journal is starting** — one call in `main.ts`, and a dynamic import on
 * each side, so neither journal loads the other's modules:
 *
 * - **The simulator's journal** (SIM): `boot.ts` — its practice account, token, clock and page (D-741, D-744, D-735).
 *   Hands back its slippage for the exports (D-749).
 * - **His journal** (WORK): the simulator's supervisor (`supervisor/`, SIM-3, D-750) — started from his window, shown in
 *   it, ended with it. Hands back nothing.
 */
export interface InstanceSideDeps {
  readonly connectorUrl: string
  readonly clientRoot: string | null
  readonly db: Db
  readonly terminal: TerminalSource
  readonly secretsRoot: string
  /** The journal this process writes: a SIM root inside it is refused (D-750). */
  readonly dataRoot: string
  readonly env: NodeJS.ProcessEnv
}

export async function mountInstanceSide(app: Hono, instance: JournalInstance, deps: InstanceSideDeps): Promise<{ slippagePoints: (day: string) => number | null } | null> {
  if (instance === 'SIM') return (await import('./boot.ts')).startSim(app, deps)
  ;(await import('./supervisor/routes.ts')).mountSimSupervisor(app, { workDataRoot: deps.dataRoot, env: deps.env, clientRoot: deps.clientRoot })
  return null
}

import { Hono } from 'hono'

import type { TerminalSource } from '../terminal/connector.ts'

/**
 * `GET /api/terminal` — what the MetaTrader terminal holds right now, read on request and wired to nothing
 * (day 16).
 *
 * **Mounted by `main.ts`, not inside `createApp`** (D-241). No route built by `createApp` can reach the
 * connector, because none is given it: the journal's existing paths cannot depend on MetaTrader by
 * construction, not by care. (`app.ts` is also at its line ceiling, D-141.) The typed client is built from
 * this sub-app's own type, so D-007 still holds for it.
 *
 * `connector_url` is the resolved address, for the same reason `/api/health` reports resolved paths: a test
 * run can assert which connector it was pointed at, rather than believe it (§7's banner).
 */
export function terminalRoutes(source: TerminalSource) {
  return new Hono().get('/', async (c) => {
    const reading = await source.read(c.req.raw.signal)
    return c.json({ connector_url: source.url, reading })
  })
}

export const TERMINAL_PATH = '/api/terminal'

/** How `main.ts` mounts it; the integration test mounts it the same way. */
export function mountTerminal(app: Hono, source: TerminalSource): void {
  app.route(TERMINAL_PATH, terminalRoutes(source))
}

export type TerminalAppType = ReturnType<typeof terminalRoutes>

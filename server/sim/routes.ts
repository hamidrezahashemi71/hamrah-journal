import fs from 'node:fs'
import path from 'node:path'

import { zValidator } from '@hono/zod-validator'
import type { Hono } from 'hono'

import { CSP_HEADER, pagePolicy } from '../../shared/security/csp.ts'
import { SIM_CLOCK_API, SimClockOpSchema, SimClockSchema, type SimClock } from '../../shared/sim/clock.ts'
import { SIM_TRADE_API, SimTradeAnswerSchema, SimTradeSchema } from '../../shared/sim/trade.ts'
import { BROWSER_CLOCK_PATH, browserClockScript, withBrowserClock } from './browser-clock.ts'
import { followClock } from './sim-time.ts'

/**
 * **What only the SIM journal serves** (SIM-1, D-735) — mounted at the start (`start/journal.ts`) in SIM alone, after it has checked the clock
 * preload is loaded (this module imports it, and it refuses to load anywhere else).
 *
 * - `GET` and `POST /api/sim/clock`: the replay's clock, passed through — a control goes to the replay, and its answer
 *   is what this process's clock (`followClock`) and the page's then follow. A replay that does not answer is a 502
 *   with `refused: 'replay'`, said in the transport bar.
 * - `GET /api/sim/browser-clock.js`: the page's clock (`browser-clock.ts`).
 * - `POST /api/sim/trade`: the manual trade (SIM-2b, D-748), passed to the replay as it is; its refusal comes back a 400.
 * - The built page (`pnpm sim` serves `dist/`, as WORK does) with that script's tag first in its head. Registered
 *   before `serveClient`, so the page is answered here and every other file there; WORK's page is the file itself.
 */
export interface SimRouteDeps {
  readonly connectorUrl: string
  /** The built client, or null under Vite (the SIM e2e run: `vite.sim.config.ts` puts the tag in). */
  readonly clientRoot: string | null
}

const REPLAY_TIMEOUT_MS = 10_000

export function mountSim(app: Hono, { connectorUrl, clientRoot }: SimRouteDeps): void {
  const replayClock = async (init?: RequestInit): Promise<SimClock | null> => {
    try {
      const response = await fetch(`${connectorUrl.replace(/\/+$/, '')}/sim/clock`, { redirect: 'error', signal: AbortSignal.timeout(REPLAY_TIMEOUT_MS), ...init })
      if (!response.ok) return null
      const clock = SimClockSchema.parse(await response.json())
      followClock(clock)
      return clock
    } catch {
      return null // the replay is not answering: the bar says so, and the clock stays where it last was
    }
  }

  app.get(SIM_CLOCK_API, async (c) => {
    const clock = await replayClock()
    return clock === null ? c.json({ refused: 'replay' } as const, 502) : c.json(clock)
  })
  app.post(SIM_CLOCK_API, zValidator('json', SimClockOpSchema), async (c) => {
    const clock = await replayClock({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(c.req.valid('json')) })
    return clock === null ? c.json({ refused: 'replay' } as const, 502) : c.json(clock)
  })

  // The manual trade (SIM-2b, D-748): passed through as it is — the replay judges it, this journal places nothing.
  app.post(SIM_TRADE_API, zValidator('json', SimTradeSchema), async (c) => {
    try {
      const response = await fetch(`${connectorUrl.replace(/\/+$/, '')}/sim/trade`, {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(REPLAY_TIMEOUT_MS),
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(c.req.valid('json')),
      })
      const answer = SimTradeAnswerSchema.parse(await response.json())
      return c.json(answer, answer.ok ? 200 : 400)
    } catch {
      return c.json({ refused: 'replay' } as const, 502)
    }
  })

  const script = browserClockScript()
  app.get(BROWSER_CLOCK_PATH, (c) => c.body(script, 200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-cache' }))

  if (clientRoot === null) return
  const page = (): string => {
    const html = fs.readFileSync(path.join(clientRoot, 'index.html'), 'utf8')
    const marked = withBrowserClock(html)
    if (marked === html) throw new Error(`${clientRoot}/index.html has no <head> to put the SIM clock in`)
    return marked
  }
  // The page's policy, the simulator's variant: framed by his window on another loopback port (SEC-1, D-1060).
  const policy = pagePolicy('SIM')
  for (const route of ['/', '/index.html']) {
    app.get(route, (c) => {
      c.header('Cache-Control', 'no-cache')
      c.header(CSP_HEADER, policy)
      return c.html(page())
    })
  }
}

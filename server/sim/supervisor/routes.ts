import { zValidator } from '@hono/zod-validator'
import type { Hono } from 'hono'

import type { Instrument } from '../../../shared/schemas/instrument.ts'
import { SIM_ENGINE_API, SimDayChoiceSchema, SimSettingsSchema } from '../../../shared/sim/engine.ts'
import { SIM_PACKS_API, SimPacksTextSchema } from '../../../shared/sim/packs.ts'
import { DEFAULT_SIM_ROOT } from '../launch-config.ts'
import { SIM_DIST } from '../engine.ts'
import { readPacks } from './packs-file.ts'
import { filePickerFor, type FilePicker } from './pick-file.ts'
import { createSimSupervisor, type SimSupervisor } from './supervisor.ts'
import { testSimPage } from './test-page.ts'

/**
 * **His journal's side of the simulator** (SIM-3, D-750): mounted at the start (`start/journal.ts`) in WORK alone — the SIM journal never
 * serves these, so the simulator cannot start a simulator.
 *
 * - `GET /api/sim-engine`: the engine's state, its page once it answered as ours, the refusals, the two settings.
 * - `POST …/start`, `…/stop`, `…/heartbeat` (D-751: the window's "still open").
 * - `PUT …/settings`: the bar file and the broker offset (D-753); a running engine restarts on them.
 * - `POST …/pick-file`: Windows' file dialog, starting in the current bar file's folder.
 * - `GET …/days`, `POST …/day`, `GET`/`PUT …/packs`: the day picker — the file's days, the day to play, his packs.
 */
export function mountSimEngine(app: Hono, supervisor: SimSupervisor, pickFile: FilePicker): void {
  /**
   * **Only his own window may drive it** (data-integrity-reviewer, SIM-3a): start, stop and the file dialog take no body,
   * so a page on another site could send them without a preflight. A browser says where a request comes from in
   * `Sec-Fetch-Site`; anything but his own page (`same-origin`) or a typed address (`none`) is refused. A request with no
   * such header is not a browser's, and loopback (D-001) already keeps it to this machine.
   */
  app.use(`${SIM_ENGINE_API}/*`, async (c, next) => {
    const site = c.req.header('Sec-Fetch-Site')
    if (site !== undefined && site !== 'same-origin' && site !== 'none') return c.json({ error: 'only his journal’s own page drives the simulator' }, 403)
    await next()
    return undefined
  })
  app.get(SIM_ENGINE_API, async (c) => c.json(await supervisor.status()))
  app.post(`${SIM_ENGINE_API}/start`, async (c) => c.json(await supervisor.start()))
  app.post(`${SIM_ENGINE_API}/stop`, async (c) => {
    await supervisor.stop()
    return c.json(await supervisor.status())
  })
  app.post(`${SIM_ENGINE_API}/heartbeat`, (c) => {
    supervisor.heartbeat()
    return c.body(null, 204)
  })
  app.put(`${SIM_ENGINE_API}/settings`, zValidator('json', SimSettingsSchema), async (c) => {
    try {
      return c.json(await supervisor.saveSettings(c.req.valid('json')))
    } catch (cause: unknown) {
      return c.json({ error: cause instanceof Error ? cause.message : String(cause) }, 400)
    }
  })
  // The day picker (SIM-3 item 3): the bar file's days, his packs, and the day to play (D-754, D-755).
  app.get(`${SIM_ENGINE_API}/days`, async (c) => {
    try {
      const listing = await supervisor.days()
      return c.json({ days: listing.days === null ? null : [...listing.days], error: listing.error })
    } catch (cause: unknown) {
      return c.json({ days: null, error: cause instanceof Error ? cause.message : String(cause) })
    }
  })
  app.post(`${SIM_ENGINE_API}/day`, zValidator('json', SimDayChoiceSchema), async (c) => {
    try {
      return c.json(await supervisor.playDay(c.req.valid('json')))
    } catch (cause: unknown) {
      return c.json({ error: cause instanceof Error ? cause.message : String(cause) }, 400)
    }
  })
  app.get(SIM_PACKS_API, (c) => {
    const answer = readPacks(supervisor.layout.root)
    return answer.ok ? c.json({ packs: answer.packs, text: answer.text }) : c.json({ error: answer.error }, 400)
  })
  app.put(SIM_PACKS_API, zValidator('json', SimPacksTextSchema), (c) => {
    const answer = supervisor.savePacks(c.req.valid('json').text)
    return answer.ok ? c.json({ packs: answer.packs, text: answer.text }) : c.json({ error: answer.error }, 400)
  })

  app.post(`${SIM_ENGINE_API}/pick-file`, async (c) => {
    const { settings } = await supervisor.status()
    return c.json({ path: await pickFile(settings?.bars ?? null) })
  })
}

export interface SimSupervisorWiring {
  readonly workDataRoot: string
  readonly env: NodeJS.ProcessEnv
  /** The built client his journal serves, or null under Vite: the SIM journal serves `dist/` then. */
  readonly clientRoot: string | null
  /** His trade-proved definitions of a symbol, handed to the SIM journal at each start (D-841). */
  readonly provedDefinitions: (symbol: string) => readonly Instrument[]
}

/** His journal's supervisor, on `HAMRAH_SIM_ROOT` or the simulator's own folder beside the repository (D-739). */
export function mountSimSupervisor(app: Hono, { workDataRoot, env, clientRoot, provedDefinitions }: SimSupervisorWiring): SimSupervisor {
  const test = testSimPage(env)
  const supervisor = createSimSupervisor({
    root: env.HAMRAH_SIM_ROOT?.trim() || DEFAULT_SIM_ROOT, workDataRoot, env, client: test.client ?? clientRoot ?? SIM_DIST, page: test.page, provedDefinitions,
  })
  mountSimEngine(app, supervisor, filePickerFor(env))
  return supervisor
}
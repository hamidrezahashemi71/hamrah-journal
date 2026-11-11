import crypto from 'node:crypto'

import type { Hono } from 'hono'

import type { Db } from '../db/connection.ts'
import { createExecutorTokenStore } from '../executor/token-store.ts'
import type { TerminalSource } from '../terminal/connector.ts'
import type { InstrumentAuto } from '../terminal/instrument-auto.ts'
import { mountSim, type SimRouteDeps } from './routes.ts'
import { SIM_WORK_INSTRUMENTS_API } from '../../shared/sim/work-instruments.ts'
import { localDay } from '../../shared/time.ts'
import { workInstrumentRoutes } from './work-instruments.ts'
import { currentClock, realNowMs } from './sim-time.ts'
import { ensureSimAccount } from './sim-account.ts'
import type { SimSide } from './instance-side.ts'
import { SIM_PLAYER_API } from '../../shared/sim/player/api.ts'
import { createOhlcBarsSource } from '../terminal/bars-source.ts'
import { createPlayerPass } from './player/pass.ts'
import { createPlayerReplay } from './player/replay.ts'
import { playerRoutes } from './player/routes.ts'

/**
 * **What the start does for the simulator, and only for it** (`start/journal.ts`, before listen in SIM) — one dynamic import, so his journal never loads
 * these modules (`routes.ts` imports the clock preload's, which refuses to load outside SIM).
 *
 * 1. Its practice account, bound to the replay's login (F2, D-741) — before anything serves, so the live guard's first
 *    poll already finds it bound. A replay that gives no account refuses the start, as every refused start: exit 1.
 * 2. Its executor token (SIM-2, D-744): written into **its own** `secrets/executor.json` when there is none, so a plan
 *    can be sent at once — the replay's double of the EA reads the same file (`pnpm sim` passes its path). His
 *    journal's token is in his data root and is never read here.
 * 3. Its clock and its page (D-735).
 * 4. The route his journal's supervisor posts its trade-proved definitions to (`work-instruments.ts`, D-841).
 * 5. The mechanical player (SIM-4): its switch, its day line and its pass (`player/`).
 *
 * It hands back what the rest of the start needs of the simulator: its slippage for the exports (SIM-F6, D-749) — the
 * replay's setting now, said only of the day being played (this journal's today, on the played clock). Another day's
 * fills may have run at another setting, and an empty cell is honest where a number would not be
 * (data-integrity-reviewer, SIM-2b). And the host's real clock, which the preload leaves alone: the BRK passes time
 * their pair of reads by it, at any speed and while paused (D-880).
 */
export async function startSim(app: Hono, deps: SimRouteDeps & { readonly db: Db; readonly terminal: TerminalSource; readonly secretsRoot: string; readonly instruments: InstrumentAuto }): Promise<SimSide> {
  const tokens = createExecutorTokenStore(deps.secretsRoot)
  if (tokens.read() === null) tokens.write(crypto.randomBytes(24).toString('base64url'))
  try {
    console.log(await ensureSimAccount(deps.db, 'SIM', deps.terminal, new Date(), () => crypto.randomUUID()))
  } catch (cause: unknown) {
    console.error(`hamrah SIM refused to start: ${cause instanceof Error ? cause.message : String(cause)}`)
    deps.db.close()
    process.exit(1)
  }
  mountSim(app, deps)
  // 4. His journal's trade-proved definition of the played symbol, posted by his supervisor at the start (UX-7 item 9, D-841).
  app.route(SIM_WORK_INSTRUMENTS_API, workInstrumentRoutes({ db: deps.db, terminal: deps.terminal, auto: deps.instruments, now: () => new Date() }))
  // 5. The mechanical player (SIM-4): its switch and day line, and its pass on the one loop — here alone, so his journal
  //    has neither (the brief's "a WORK instance refuses the toggle entirely": the path does not exist there).
  const replay = createPlayerReplay(deps.connectorUrl)
  const newId = (): string => crypto.randomUUID()
  app.route(SIM_PLAYER_API, playerRoutes({ db: deps.db, replay, now: () => new Date(), newId }))
  // The replay serves no calendar (SIM-R2, D-731): the twin's breakout lines read news as unknown, as his do in SIM.
  const player = createPlayerPass({ db: deps.db, replay, bars: createOhlcBarsSource(deps.connectorUrl), calendar: { of: () => null }, hostNowMs: realNowMs, newId })
  return { slippagePoints: (day) => (day === localDay() ? currentClock().slippage_points : null), hostNowMs: realNowMs, passes: [player] }
}

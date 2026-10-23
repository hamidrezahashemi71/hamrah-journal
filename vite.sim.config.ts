import { mergeConfig, type Plugin } from 'vite'

import { withBrowserClock } from './server/sim/browser-clock.ts'
import base from './vite.config.ts'

/**
 * **The SIM page under Vite, for the SIM e2e spec** (SIM-1, D-735) — `vite.config.ts` itself, plus the one thing the SIM
 * journal's server does for its built page: the clock's tag first in the head (`withBrowserClock`). The script is
 * fetched from the SIM journal through the `/api` proxy, as everything else is. `pnpm dev` and `pnpm build` never read
 * this file, so his journal's page is untouched by it.
 */
const simClock = (): Plugin => ({ name: 'hamrah-sim-clock', transformIndexHtml: (html) => withBrowserClock(html) })

export default mergeConfig(base, { plugins: [simClock()] })

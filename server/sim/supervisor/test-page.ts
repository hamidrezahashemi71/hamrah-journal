import path from 'node:path'

import { isTestJournal } from '../../db/e2e-root.ts'
import { JOURNAL_SERVER_PORT } from '../../http/listen.ts'

/**
 * **A test run's simulator page** (SIM-3c, `e2e/sim-one-window.spec.ts`): under Vite the e2e journal has no built client
 * to hand the SIM journal, and the frame must show the page as the tree is now — not a `dist/` built some days ago. So a
 * test names a SIM page its own Vite serves (`HAMRAH_SIM_PAGE`) and no client for the SIM journal (`HAMRAH_SIM_CLIENT=none`).
 *
 * **Read under a test's journal only** (`HAMRAH_DATA_ROOT` naming `data-e2e/` or a shard of it): his journal never takes either from its environment, so
 * nothing can point his window's frame anywhere but the SIM journal it started. And only a loopback address, never his
 * journal's own port.
 */
export interface TestSimPage {
  /** The launcher's `--client` instead of the built folder; null: as his journal decides. */
  readonly client: 'none' | null
  /** The frame's origin instead of the SIM journal's; null: the SIM journal's. */
  readonly page: string | null
}

const LOOPBACK = /^http:\/\/127\.0\.0\.1:(\d{4,5})$/

export function testSimPage(env: NodeJS.ProcessEnv): TestSimPage {
  // A test's journal is `data-e2e/` or one of its shards — not merely a data root named in the environment, which his
  // own `pnpm dev` could name too (data-integrity-reviewer, SIM-3c).
  const dataRoot = env.HAMRAH_DATA_ROOT?.trim() ?? ''
  if (dataRoot === '' || !isTestJournal(path.resolve(dataRoot))) return { client: null, page: null }
  const asked = env.HAMRAH_SIM_PAGE?.trim() ?? ''
  const port = LOOPBACK.exec(asked)?.[1]
  const page = port === undefined || Number(port) === JOURNAL_SERVER_PORT ? null : asked
  return { client: env.HAMRAH_SIM_CLIENT === 'none' ? 'none' : null, page }
}

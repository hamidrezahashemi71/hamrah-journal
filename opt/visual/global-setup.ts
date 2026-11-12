import fs from 'node:fs'

import { FIXTURE } from '../fixture/facts.ts'
import { copyFixtureInto, newRunRoot, startOptServer } from '../lib/server-process.ts'

/** A fresh fixture copy served by the built page on the frozen clock; its address handed to the specs, its folder removed after. */
export default async function globalSetup(): Promise<() => Promise<void>> {
  const root = newRunRoot('visual')
  copyFixtureInto(root)
  const server = await startOptServer({ root, frozenAt: FIXTURE.frozenAt })
  process.env.OPT_VISUAL_URL = server.url
  return async () => {
    await server.stop()
    fs.rmSync(root, { recursive: true, force: true })
  }
}

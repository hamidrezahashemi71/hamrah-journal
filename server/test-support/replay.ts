import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { startReplay, type ReplayOptions, type ReplayProcess, type ReplaySource } from '../sim/replay-process.ts'
import { reserveFetchablePort } from './fetchable-port.ts'

/**
 * **The Python replay connector on a free port, for a test** (SIM-1) — with its own temporary recorder folder, never
 * MetaTrader's Common folder, removed on `close`. The port is one `fetch` will call (`fetchable-port.ts`, D-327),
 * chosen **before** the replay starts, so it starts once: the replay counts its starts beside its config and numbers
 * tickets from the count (D-754), and a second start in the same root handed out 6000001 (FLAKY-2, D-976).
 *
 * `firstPort` is the port offered first (a test hands it one `fetch` refuses, to see it passed by).
 */
export interface TestReplay extends ReplayProcess {
  readonly recorderFolder: string
}

export async function startTestReplay(source: ReplaySource, options: Partial<ReplayOptions> = {}, firstPort = 0): Promise<TestReplay> {
  const recorderFolder = options.recorderFolder ?? mkdtempSync(join(tmpdir(), 'hamrah-sim-recorder-'))
  const port = await reserveFetchablePort(firstPort)
  const replay = await startReplay({ ...options, source, recorderFolder, port })
  return {
    ...replay,
    recorderFolder,
    close: async () => {
      await replay.close()
      if (options.recorderFolder === undefined) rmSync(recorderFolder, { recursive: true, force: true })
    },
  }
}

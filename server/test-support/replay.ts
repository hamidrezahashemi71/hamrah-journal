import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { startReplay, type ReplayOptions, type ReplayProcess, type ReplaySource } from '../sim/replay-process.ts'
import { FETCH_BAD_PORTS } from './fetchable-port.ts'

/**
 * **The Python replay connector on a free port, for a test** (SIM-1) — with its own temporary recorder folder, never
 * MetaTrader's Common folder, removed on `close`. A port `fetch` refuses to call (`fetchable-port.ts`, D-327) is
 * given back and another taken, for that file's reason.
 */
export interface TestReplay extends ReplayProcess {
  readonly recorderFolder: string
}

const ATTEMPTS = 10

export async function startTestReplay(source: ReplaySource, options: Partial<ReplayOptions> = {}): Promise<TestReplay> {
  const recorderFolder = options.recorderFolder ?? mkdtempSync(join(tmpdir(), 'hamrah-sim-recorder-'))
  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
    const replay = await startReplay({ ...options, source, recorderFolder, port: 0 })
    if (!FETCH_BAD_PORTS.has(replay.port)) {
      return {
        ...replay,
        recorderFolder,
        close: async () => {
          await replay.close()
          if (options.recorderFolder === undefined) rmSync(recorderFolder, { recursive: true, force: true })
        },
      }
    }
    await replay.close()
  }
  throw new Error(`no fetchable port in ${String(ATTEMPTS)} attempts`)
}

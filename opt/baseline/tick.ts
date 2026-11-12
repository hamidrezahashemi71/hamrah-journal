import { performance } from 'node:perf_hooks'

import { openDb } from '../../server/db/connection.ts'
import { dataPathsOf } from '../../server/db/paths.ts'
import type { Guard } from '../../server/live/tick.ts'
import { composeJournal } from '../../server/start/journal.ts'
import { DEAD_CONNECTOR_URL, optServerEnv, runFolders } from '../lib/harness.ts'
import { freeOptPort } from '../lib/server-process.ts'

/**
 * **The 5-second loop's tick, timed in-process** (OPT-0 §6) — the journal composed exactly as a start composes it, with
 * a `startLoop` that arms nothing and hands the loop over instead (the in-process tests' seam, D-958). A **floor**, not
 * the live cost: there is no MetaTrader behind it, so the guard reads nothing and judges nothing.
 *
 * `guard: 'off'` times the passes alone (reminders, sweep, executor, AI, signals, conditions, breakouts, outcomes, edge,
 * tips, prep, plan lines); `guard: 'on'` adds the guard's tick against the dead connector — dominated by how long the
 * refusal takes, which is the OS's number, not ours. `drained` waits for the passes' own unawaited work as well.
 */
export interface TickTimes { readonly guard: 'off' | 'on'; readonly passes: readonly string[]; readonly tickMs: number[]; readonly drainedMs: number[] }

const drain = async (): Promise<void> => {
  for (let turn = 0; turn < 5; turn += 1) await new Promise<void>((resolve) => { setImmediate(resolve) })
}

export async function tickTimes(root: string, ticks: number, guard: 'off' | 'on'): Promise<TickTimes> {
  const folders = runFolders(root)
  const db = openDb(dataPathsOf(folders.journal).dbFile)
  const handedOver: { loop: Pick<Guard, 'tick'> | null } = { loop: null }
  try {
    const { loop: armed } = await composeJournal({
      db, instance: 'WORK', identity: { root: null, commit: null, build: null }, connectorUrl: DEAD_CONNECTOR_URL, clientRoot: null, clientUrl: 'http://127.0.0.1:5173',
      env: optServerEnv({ root, port: await freeOptPort(), guard }, process.env),
      paths: { dataRoot: folders.journal, ...dataPathsOf(folders.journal), exportRoot: `${folders.journal}/exports` },
      startLoop: (loop) => { handedOver.loop = loop },
    })
    const handed = handedOver.loop
    if (handed === null) throw new Error('the journal armed no loop')
    const tickMs: number[] = []
    const drainedMs: number[] = []
    for (let tick = 0; tick < ticks; tick += 1) {
      const started = performance.now()
      await handed.tick()
      tickMs.push(performance.now() - started)
      await drain()
      drainedMs.push(performance.now() - started)
    }
    return { guard, passes: armed.passes, tickMs, drainedMs }
  } finally {
    db.close()
  }
}

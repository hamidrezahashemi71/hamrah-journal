import type { Hono } from 'hono'

import { emptiedJournalFile } from '../../shared/plan-lines/names.ts'
import type { Db } from '../db/connection.ts'
import { PLAN_CHART_PATH } from '../http/plan-chart-routes.ts'
import { createIndicatorStore } from '../plan-chart/indicator-store.ts'
import { getAccount } from '../repository/accounts.ts'
import { createPlanLinesFiles, planLinesFolder, type PlanLinesFiles } from './files.ts'
import { levelRoutes } from './level-routes.ts'
import { accountFilesOf, journalFilesOf, writesFilesFor, type WantedFile } from './wanted.ts'

/**
 * **The journal's files for «Hamrah Prep» — a pass on the server's one loop** (PLAN-LINES-1, D-960; CHART-1, D-1128). There
 * is no "a plan changed" event to hang it on: a plan stops being open in a dozen places (his withdrawal, «از دست رفت», the
 * morning sweep, the broker's closure, a fill, a delete), an order moves, a trade closes, the broker day turns. So every
 * tick derives what each file should say from the journal (`wanted.ts`) and writes it only when its bytes differ from
 * what is on the disk. "At once" is within one tick; a write that cannot wait for one (a level he just drew — session 2's
 * route) asks `writeAccount`.
 *
 * - **Compared with the disk, byte for byte, every time**: a restart rewrites nothing; a file cleared or overwritten by
 *   another hand is put right on the next tick.
 * - **A file no one asks for any more is emptied** (its account archived, deleted or unbound, an instrument gone) — by its
 *   own kind's envelope (`emptiedJournalFile`), its header kept: the chart lets go now, not at broker midnight.
 * - **Off in the simulator**, as the prep pass. A write that fails, a missing folder, an account with no clock, a row a
 *   file cannot carry: said once in the log — the strip has nothing to say about a chart line (PREP-1's S5).
 */
export interface PlanLinesPass {
  tick(now: Date): void
  /**
   * One account's files written now (session 2's level routes, after their transaction): `written` — on the disk, or
   * already so; `pending` — a write failed and the next tick puts it right; `none` — this journal writes no file for it
   * (not his journal, no prep folder, the simulator, an unbound, archived or clockless account).
   */
  writeAccount(accountId: string, now: Date): 'written' | 'pending' | 'none'
}

/**
 * **The `chart-lines` module's one door into the server** (CHART-1, D-1128, D-1129; the plan's §2.5): its files in the prep
 * folder, its pass on the loop, «اندیکاتور»'s store, and its four routes (`level-routes.ts`, under `/api/plan-chart`) — so
 * `live/mount.ts` calls one function. Here, in the file `live/mount.ts` already imported, because the import ratchet admits
 * no new core → module edge (D-1054) — which is also why the routes are registered here, where the level write can ask the
 * pass for its file, and not beside the plan-chart switch in `createApp`. Not switchable yet ("off" paths are MOD-2's
 * work), but this is its one door. His journal alone writes into the prep folder (`planLinesFolder`); off in the simulator.
 */
export function mountPlanLines(deps: { readonly app: Hono; readonly db: Db; readonly env: NodeJS.ProcessEnv; readonly dataRoot: string; readonly sim: boolean }): PlanLinesPass {
  const folder = planLinesFolder(deps.env)
  const files = folder === null ? null : createPlanLinesFiles(folder)
  const store = createIndicatorStore(deps.dataRoot) // one per process: it remembers what it read
  const pass = createPlanLinesPass({ db: deps.db, files, sim: deps.sim, overrides: () => store.read() })
  deps.app.route(PLAN_CHART_PATH, levelRoutes({ db: deps.db, now: () => new Date(), pass, store, files: deps.sim ? null : files }))
  return pass
}

const sameBytes = (a: Uint8Array | null, b: Uint8Array): boolean => a !== null && a.length === b.length && a.every((byte, index) => byte === b[index])

export function createPlanLinesPass(deps: {
  readonly db: Db
  /** Null: this journal writes no file — it is not his (`planLinesFolder`), or there is no Common folder. Silent. */
  readonly files: PlanLinesFiles | null
  readonly sim: boolean
  /** His overrides of the indicator's display inputs — none until «اندیکاتور»'s store (session 2). */
  readonly overrides: () => Readonly<Record<string, string>>
  readonly report?: (line: string) => void
}): PlanLinesPass {
  const said = new Map<string, string>()
  const sink = deps.report ?? ((line: string) => { console.error(line) })
  const sayOnce = (key: string, line: string): void => {
    if (said.get(key) === line) return
    said.set(key, line)
    sink(`plan-lines: ${line}`)
  }
  const encoder = new TextEncoder()
  /** The file made to hold `bytes` — read from the disk each time, never from a memory of it. Failure: said once, false. */
  const put = (files: PlanLinesFiles, name: string, bytes: () => Uint8Array | null): boolean => {
    try {
      const wanted = bytes()
      if (wanted === null || sameBytes(files.read(name), wanted)) return true
      files.write(name, wanted)
      said.delete(name)
      return true
    } catch (cause: unknown) {
      sayOnce(name, `${name} not written — ${message(cause)}; tried again on the next tick`)
      return false
    }
  }
  /** A wanted file built and written under one guard: a build that throws is this file's alone (the reviewer's finding 1). */
  const putWanted = (files: PlanLinesFiles, file: WantedFile): boolean => put(files, file.name, () => {
    const built = file.build()
    if (built.skipped.length > 0) sayOnce(`skipped:${file.name}`, `${file.name}: left out — ${built.skipped.join(', ')}`)
    return encoder.encode(built.text)
  })
  const message = (cause: unknown): string => (cause instanceof Error ? cause.message : String(cause))
  /** The folder, when this run writes to one now. */
  const writable = (): PlanLinesFiles | null => {
    const files = deps.files
    if (deps.sim || files === null) return null
    if (!files.ready()) {
      sayOnce('folder', 'no prep folder — «Hamrah Prep» has not run on this machine, so no file of the journal is written')
      return null
    }
    said.delete('folder')
    return files
  }
  return {
    tick(now) {
      const files = writable()
      if (files === null) return
      const { files: wanted, noClock, failed } = journalFilesOf(deps.db, now, deps.overrides())
      for (const name of noClock) sayOnce(`clock:${name}`, `${name}: its broker clock was never measured — no broker day, so no plans or levels file`)
      for (const { name, cause } of failed) sayOnce(`account:${name}`, `${name}: its files could not be read — ${message(cause)}; they stay as they are, and nothing is emptied until they can be`)
      const names = new Set<string>()
      for (const file of wanted) {
        names.add(file.name)
        putWanted(files, file)
      }
      if (failed.length > 0) return // an account's files that could not be named are never taken for no one's
      for (const name of files.list()) {
        if (!names.has(name)) put(files, name, () => { const bytes = files.read(name); return bytes === null ? null : emptiedJournalFile(name, bytes) })
      }
    },
    writeAccount(accountId, now) {
      try {
        const files = writable() // inside the guard: a folder that cannot be read is `pending`, never a 500 (the reviewer's minor 2)
        if (files === null) return 'none'
        const account = getAccount(deps.db, accountId)
        if (account === null || !writesFilesFor(deps.db, account)) return 'none'
        const own = accountFilesOf(deps.db, account, now, deps.overrides())
        if (!own.clock) return 'none'
        return own.files.map((file) => putWanted(files, file)).every(Boolean) ? 'written' : 'pending'
      } catch (cause: unknown) {
        sayOnce(`account:${accountId}`, `${accountId}: its files could not be read — ${message(cause)}; the next tick tries again`)
        return 'pending' // the stored rows stand; never a 500 for a file (the plan's §2.3)
      }
    },
  }
}

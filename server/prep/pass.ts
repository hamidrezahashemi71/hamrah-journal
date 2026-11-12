import { nowIsoWithOffset } from '../../shared/time.ts'
import type { PrepFiles } from './files.ts'
import { importPrepFile, type PrepImportDeps } from './import.ts'

/**
 * **The prep folder's watcher — a pass on the server's one loop** (PREP-1 item 2, D-939). There is no `fs.watch` and
 * no timer of its own: `timer-confinement.test.ts` allows one timer in the server (`server/live/loop.ts`, every five
 * seconds), and every pass rides it. Each tick lists the folder; a file is read again only when its size or time moved,
 * so a quiet folder costs one listing.
 *
 * - **Off in the simulator** — a replayed day takes no prep (SIM-4 asks for its own later; PREP-1 item 4 of the spec).
 * - **Nothing while the guard is `starting`** (UX-8 A5, D-979): the passes run before the guard's tick, so a start finds
 *   a 09:30 file before the guard has judged once; the card's account line is written at import and kept, so it waits.
 * - A file being written (`partial`) is not marked read: the next tick tries it again, and nothing is reported.
 * - A file `waiting` for what the journal may yet learn (a login, a symbol, the broker clock), and a file whose read
 *   threw, are not marked read either: tried again on every tick, **reported once** for that version of the file.
 * - A refusal is final for that version: marked read, reported once, read again only when the file changes. Nothing is
 *   shown on the strip for any of them (S5): the card that did not come is the sign, and the log says why.
 * - `changedAt()` moves when a run was kept, and joins the status the day view polls, so a card made at 09:30 appears
 *   with no reload (UI_DESIGN_SYSTEM §9 S4).
 */
export interface PrepPass {
  tick(): void
  changedAt(): string | null
}

/** How many of the loop's five-second ticks a start waits for the guard's first judgement: a minute. */
export const STARTING_TICKS_MAX = 12

export function createPrepPass(deps: PrepImportDeps & { readonly files: PrepFiles; readonly sim: boolean; readonly report?: (line: string) => void }): PrepPass {
  let startingTicks = 0
  const read = new Map<string, string>()
  const reported = new Map<string, string>()
  let changed: string | null = null
  const sink = deps.report ?? ((line: string) => { console.error(line) })
  const reportOnce = (name: string, version: string, line: string): void => {
    if (reported.get(name) === version) return
    reported.set(name, version)
    sink(`prep: ${name} ${line}`)
  }
  const look = (name: string, version: string): void => {
    const text = deps.files.read(name)
    if (text === null) return
    const outcome = importPrepFile(deps, name, text)
    if (outcome.state === 'partial') return
    if (outcome.state === 'waiting') {
      reportOnce(name, version, `waits — ${outcome.reason}: ${outcome.detail}`)
      return
    }
    read.set(name, version)
    if (outcome.state === 'imported') changed = nowIsoWithOffset(deps.now())
    if (outcome.state === 'refused') reportOnce(name, version, `not taken — ${outcome.reason}: ${outcome.detail}`)
  }
  return {
    tick() {
      if (deps.sim) return
      // The guard has not judged once yet (a start): an account line read now would be «نامعلوم», frozen in the card for
      // the day though the header shows the budget a tick later (UX-8 A5, D-979). The file waits, unreported — for a
      // minute at most: a guard whose every first tick fails never leaves `starting`, and the card must still come
      // (data-integrity-reviewer, UX-8 m3), with the honest «نامعلوم».
      if (deps.status().state === 'starting' && startingTicks < STARTING_TICKS_MAX) {
        startingTicks += 1
        return
      }
      for (const listed of deps.files.list()) {
        const version = `${String(listed.modifiedMs)}:${String(listed.size)}`
        if (read.get(listed.name) === version) continue
        try {
          look(listed.name, version)
        } catch (cause: unknown) {
          // The transaction rolled back whole; tried again next tick, said once (`data-integrity-reviewer`, PREP-1).
          reportOnce(listed.name, version, `could not be read — ${cause instanceof Error ? cause.message : String(cause)}`)
        }
      }
    },
    changedAt: () => changed,
  }
}

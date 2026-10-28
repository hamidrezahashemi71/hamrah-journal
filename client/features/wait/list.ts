import type { WaitKind, WaitTask } from '../../../shared/schemas/wait-task.ts'
import type { ReadableStorage, WritableStorage } from '../../app/language.ts'

/**
 * **The waiting list's pure rules** (WAIT-1, D-785) — what the box and the narrow line draw, tested without a page.
 */

/** Which kinds wear a chip on their row: «بدون نوع» is said in the form, never on the list. A table, not a branch. */
export const KIND_CHIP: Readonly<Record<WaitKind, boolean>> = { PROJECT: true, STUDY: true, BODY: true, LIFE: true, NONE: false }

/** The task the one primary action is on: the one under way, else the top of the list. */
export function topTask(tasks: readonly WaitTask[]): WaitTask | null {
  return tasks.find((task) => task.status === 'DOING') ?? tasks[0] ?? null
}

/**
 * The minutes left of a task under way, rounded up — «۱′ مانده» in its last minute, never «0′ مانده» — and 0 once they
 * are up; never more than its own minutes, though the page's minute clock (up to a minute stale) or the PC's clock may
 * stand a little before the server's start. Null for a task not under way.
 */
export function minutesLeft(task: WaitTask, nowMs: number): number | null {
  if (task.status !== 'DOING' || task.started_at === null) return null
  const end = Date.parse(task.started_at) + task.minutes * 60_000
  return Math.min(task.minutes, Math.max(0, Math.ceil((end - nowMs) / 60_000)))
}

/** A drag's result: `id` moved to where `target` stands, the rest in their order. Unchanged when either is unknown. */
export function moved(ids: readonly string[], id: string, target: string): string[] {
  const from = ids.indexOf(id)
  const to = ids.indexOf(target)
  if (from < 0 || to < 0 || from === to) return [...ids]
  const rest = ids.filter((one) => one !== id)
  rest.splice(to, 0, id)
  return rest
}

/**
 * **Whether the box is open or folded to its rail** — per browser, as the sessions box's own (`sessionsOpen.ts`), under
 * a key of its own. **Anything else is "folded"**: the box starts folded (the brief: collapsed under the sessions).
 */
export const WAIT_STORAGE_KEY = 'hamrah.waitBox'

export function readWaitOpen(storage: () => ReadableStorage): boolean {
  try {
    return storage().getItem(WAIT_STORAGE_KEY) === 'open'
  } catch {
    return false
  }
}

export function writeWaitOpen(storage: () => WritableStorage, open: boolean): void {
  try {
    storage().setItem(WAIT_STORAGE_KEY, open ? 'open' : 'folded')
  } catch {
    // The browser refused: the box still opens or folds, and is folded again on the next load.
  }
}

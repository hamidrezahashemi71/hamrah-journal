import path from 'node:path'

import { realOf, within } from '../db/e2e-root.ts'
import { DEFAULT_DATA_ROOT, servedJournalRootsHere } from '../db/paths.ts'

/** Why an export was not written — said in a sentence, and nothing was written. */
export class AnalyticsRefused extends Error {}

/**
 * **The folder an export may be written to — never inside a journal's data folder** (ANALYTICS-1), his live journal's
 * (D-973) included; by the real path too, as `simRefusals` does: a junction, a symlink or an 8.3 name for the data folder
 * is still the data folder. One function for the analytics export and the shadow signals' CSV (SIG-HIST-1, D-1076), so the
 * two can never guard differently — and a module of its own, which reaches nothing but the paths, so the shadow signals'
 * routes stay clear of every alert path (`shadow-only.test.ts`).
 */
export function refuseJournalFolder(exportRoot: string, protectedRoot?: string, servedRoots?: readonly string[]): string {
  const root = path.resolve(exportRoot)
  const guarded = [protectedRoot ?? DEFAULT_DATA_ROOT, ...(servedRoots ?? servedJournalRootsHere())].map((folder) => path.resolve(folder))
  if (guarded.some((folder) => within(root, folder) || within(realOf(root), realOf(folder)))) {
    throw new AnalyticsRefused(`refused: ${root} is inside the journal's data folder, and an export is never written there`)
  }
  return root
}

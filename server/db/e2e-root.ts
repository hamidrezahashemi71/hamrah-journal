import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { resolveDataRoot } from './paths.ts'

/**
 * **The e2e journal, and the one rule for throwing it away** (13c).
 *
 * `data-e2e/` was described as "thrown away between runs" from day 8 (D-055) and never was: it grew to
 * ~50 MB and 2,993 accounts by 13a, and a run against a grown one took 5.9 minutes where a fresh one took
 * 2.6 (13b-2). `e2e/reset-journal.ts` now empties it before the test server starts. Because that is a
 * recursive delete driven by an environment variable, **everything that could point it somewhere else is a
 * refusal**, not a fallback:
 *
 * - the variable is read by `resolveDataRoot`, the same function the server uses, so the reset and the
 *   server cannot disagree about which folder is meant — and an unset or blank variable resolves to
 *   *nothing* here, never to `data/`;
 * - the resolved path must be exactly `<repo>/data-e2e`;
 * - on disk, it must be a real directory, not a link, and its real path must still be `<repo>/data-e2e`.
 */
export const E2E_DATA_ROOT = fileURLToPath(new URL('../../data-e2e', import.meta.url))

export class ResetRefused extends Error {}

/** The pure half: which folder the variable names, and whether that is the only one this may delete. */
export function e2eRootFrom(env: NodeJS.ProcessEnv, expected: string = E2E_DATA_ROOT): string {
  const root = resolveDataRoot(env, '')
  if (root === '') throw new ResetRefused('HAMRAH_DATA_ROOT is not set, so there is no test journal to reset')
  if (root !== expected) {
    throw new ResetRefused(`HAMRAH_DATA_ROOT is ${root}, and only ${expected} may be reset`)
  }
  return root
}

/** The disk half: a link or a junction could make the right name point at the wrong folder. */
export function assertPlainDirectory(root: string, expected: string = E2E_DATA_ROOT): void {
  if (!fs.existsSync(root)) return
  if (fs.lstatSync(root).isSymbolicLink()) throw new ResetRefused(`${root} is a link, not the test journal`)
  const real = fs.realpathSync.native(root)
  const expectedReal = path.join(fs.realpathSync.native(path.dirname(expected)), path.basename(expected))
  if (real !== expectedReal) throw new ResetRefused(`${root} resolves to ${real}, not the test journal`)
}

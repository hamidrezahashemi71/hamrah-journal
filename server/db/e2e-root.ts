import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { DEFAULT_DATA_ROOT, resolveDataRoot } from './paths.ts'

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

/**
 * **What `pnpm db:reset` would destroy, and whether that is his journal** (14, D-202).
 *
 * The same file as the e2e reset's refusals, on purpose: one place knows which folders may be deleted. The e2e
 * reset may delete exactly one folder; `db:reset` may delete any scratch root — but never by default, and never
 * the journal without a human typing its path (`reset.ts`).
 *
 * - **Unset or blank is a refusal**, naming the folder it would have been — never a fallback to `data/`.
 * - **The journal is the default root or anything inside it** (`data/backups/<stamp>` holds a backup's media),
 *   compared both as written and through the real path of the nearest folder that exists, so `./data`, a
 *   redundant step or a junction onto `data/` all count.
 */
export interface ResetTarget {
  readonly root: string
  readonly isJournal: boolean
}

export function resetTargetFrom(env: NodeJS.ProcessEnv, journal: string = DEFAULT_DATA_ROOT): ResetTarget {
  const root = resolveDataRoot(env, '')
  if (root === '') {
    throw new ResetRefused(
      `HAMRAH_DATA_ROOT is not set, so db:reset would delete ${journal} — the journal. ` +
        'Point it at a scratch folder first: set HAMRAH_DATA_ROOT=<a folder you can lose>, then run it again.',
    )
  }
  const isJournal = within(root, journal) || within(realOf(root), realOf(journal))
  return { root, isJournal }
}

/** `child` is `parent` or below it. `path.relative` already ignores case on Windows. */
function within(child: string, parent: string): boolean {
  const relative = path.relative(parent, child)
  const climbs = relative === '..' || relative.startsWith(`..${path.sep}`)
  return relative === '' || (!climbs && !path.isAbsolute(relative))
}

/** The real path of a folder that may not exist yet: the nearest existing ancestor's, plus the rest. */
function realOf(target: string): string {
  let existing = path.resolve(target)
  const rest: string[] = []
  while (!fs.existsSync(existing)) {
    const parent = path.dirname(existing)
    if (parent === existing) return path.resolve(target)
    rest.unshift(path.basename(existing))
    existing = parent
  }
  return path.join(fs.realpathSync.native(existing), ...rest)
}

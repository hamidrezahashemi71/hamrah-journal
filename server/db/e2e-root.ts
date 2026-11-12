import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { CHECKOUT_ROOT, DEFAULT_DATA_ROOT, resolveDataRoot, servedJournalRootsHere } from './paths.ts'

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

/**
 * **A shard's own journal — `data-e2e/s1` … `data-e2e/s8`.**
 *
 * The e2e suite now runs as several independent Playwright processes at once, each with its own API
 * port, its own Vite port and its own journal (`server/dev/test-ports.ts`). Sharing one `data-e2e/`
 * between them would reintroduce by hand the thing the ports were separated to prevent: two runs
 * writing one database, each believing it was alone.
 *
 * The folder *shape* is decided here rather than in the launcher, because this file is the one place
 * that knows which folders may be destroyed (D-199, D-202) and a shard journal is destroyed at the
 * start of every run. One file knows the name; everything else asks it.
 *
 * **The cap is enforced, not merely described.** An earlier version of this comment claimed `MAX_SHARDS`
 * bounded the folder name while the pattern alone decided it, so `data-e2e/s9` … `s99` were accepted by a
 * recursive delete that documented itself as stopping at eight. `data-integrity-reviewer` found the gap.
 * The number is now parsed and compared, and `s9`/`s{MAX_SHARDS+1}` are in the adversarial test list.
 */
export const MAX_SHARDS = 8

/** One level below `data-e2e`, `s` and a number with no leading zero. No separators, so no traversal. */
const SHARD_FOLDER = /^s([1-9][0-9]?)$/

export function e2eShardRoot(shard: number): string {
  if (!Number.isInteger(shard) || shard < 1 || shard > MAX_SHARDS) {
    throw new ResetRefused(
      `shard ${String(shard)} is not a shard number — expected a whole number from 1 to ${String(MAX_SHARDS)}`,
    )
  }
  return path.join(E2E_DATA_ROOT, `s${String(shard)}`)
}

/**
 * `expected` itself, or one of its shard journals.
 *
 * `path.relative` is what makes this safe rather than a string prefix test: a prefix would accept
 * `data-e2e-but-actually-his` and `data-e2e/../data`, and this accepts neither. Anything outside
 * yields a `..` segment and anything deeper yields a separator, and `SHARD_FOLDER` permits neither.
 */
export function isTestJournal(root: string, expected: string = E2E_DATA_ROOT): boolean {
  if (root === expected) return true

  const named = SHARD_FOLDER.exec(path.relative(expected, root))
  if (named === null) return false

  // The cap, actually applied. `s9` is a plausible typo at four shards and must not name a deletable folder.
  const shard = Number(named[1])
  return shard >= 1 && shard <= MAX_SHARDS
}

/** The pure half: which folder the variable names, and whether that is the only one this may delete. */
export function e2eRootFrom(env: NodeJS.ProcessEnv, expected: string = E2E_DATA_ROOT): string {
  const root = resolveDataRoot(env, '')
  if (root === '') throw new ResetRefused('HAMRAH_DATA_ROOT is not set, so there is no test journal to reset')
  if (!isTestJournal(root, expected)) {
    throw new ResetRefused(
      `HAMRAH_DATA_ROOT is ${root}, and only ${expected} and its shard journals ` +
        `(${path.join(expected, 's1')} … ${path.join(expected, `s${String(MAX_SHARDS)}`)}) may be reset`,
    )
  }
  return root
}

/** The disk half: a link or a junction could make the right name point at the wrong folder. */
export function assertPlainDirectory(root: string, expected: string = E2E_DATA_ROOT): void {
  if (!fs.existsSync(root)) return
  if (fs.lstatSync(root).isSymbolicLink()) throw new ResetRefused(`${root} is a link, not the test journal`)
  const real = fs.realpathSync.native(root)
  const expectedReal = path.join(fs.realpathSync.native(path.dirname(expected)), path.basename(expected))
  if (!isTestJournal(real, expectedReal)) {
    throw new ResetRefused(`${root} resolves to ${real}, not the test journal`)
  }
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
 * - **The journal his live checkout serves** (`hamrah-live\live.json` — `hamrah-data` after the move, D-973) is
 *   `served`: never reset from here, typed or not. From the development tree it is not the default root, so before
 *   item 00 it slipped through as a scratch root and would have been wiped with no prompt.
 */
export interface ResetTarget {
  readonly root: string
  readonly isJournal: boolean
  readonly served: boolean
}

const inside = (root: string, journal: string): boolean => within(root, journal) || within(realOf(root), realOf(journal))

/** His old journal after the move — `<checkout>\data.moved-<day>`, his to delete and never a scratch root (review m6). */
function inMovedCopy(root: string, checkout: string): boolean {
  const first = path.relative(path.resolve(checkout), path.resolve(root)).split(path.sep)[0] ?? ''
  return /^data\.moved-/i.test(first) && within(root, path.join(checkout, first))
}

export function resetTargetFrom(env: NodeJS.ProcessEnv, journal: string = DEFAULT_DATA_ROOT, served: readonly string[] = servedJournalRootsHere(), checkout: string = CHECKOUT_ROOT): ResetTarget {
  const root = resolveDataRoot(env, '')
  if (root === '') {
    throw new ResetRefused(
      `HAMRAH_DATA_ROOT is not set, so db:reset would delete ${journal} — the journal. ` +
        'Point it at a scratch folder first: set HAMRAH_DATA_ROOT=<a folder you can lose>, then run it again.',
    )
  }
  return { root, isJournal: inside(root, journal), served: served.some((his) => inside(root, his)) || inMovedCopy(root, checkout) }
}

/** `child` is `parent` or below it. `path.relative` already ignores case on Windows. */
export function within(child: string, parent: string): boolean {
  const relative = path.relative(parent, child)
  const climbs = relative === '..' || relative.startsWith(`..${path.sep}`)
  return relative === '' || (!climbs && !path.isAbsolute(relative))
}

/** The real path of a folder that may not exist yet: the nearest existing ancestor's, plus the rest. */
export function realOf(target: string): string {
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

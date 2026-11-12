import fs from 'node:fs'
import path from 'node:path'

import { z } from 'zod'

/**
 * **Where a checkout's own journal is — `live.json`, or `<checkout>/data`** (DEPLOY-1, D-969).
 *
 * His journal runs from `C:\Forex Trading\hamrah-live`, a worktree detached at the last released commit, so nothing a
 * session leaves in the development tree — a new migration, half-written code — reaches it until he releases it. Its
 * database is one journal, never served from two places: `hamrah-journal\data` at the cut-over, `C:\Forex Trading\
 * hamrah-data` once `scripts\move-data.ps1` copied it out of the development tree (D-973). The live checkout names that
 * folder in `live.json` at its root — written by a first release and by the move (gitignored, like
 * `connector-python.txt`, because it holds an absolute path of this machine's).
 *
 * **Why a file, not `HAMRAH_DATA_ROOT`.** That variable set means "not his journal" in about ten places — the export
 * root, the plans file for the chart, the tip window, the pickers, the folder that opens. The live journal IS his, so the
 * variable stays unset there, and the checkout says where its journal is in a way no shell can leave behind (D-196).
 *
 * The order is unchanged at the top: `HAMRAH_DATA_ROOT` (tests, scratch roots) → `live.json` → `<checkout>/data`. A
 * development tree has no `live.json`, so it and every test resolve exactly as before.
 *
 * **Refused, by name, rather than guessed**: a file that is not this shape, a relative path, or a folder holding no
 * `hamrah.db`. A start that opened a missing database would CREATE an empty journal there — a typo would become a blank
 * journal he writes a day into and never sees again (D-059's failure, with a file as its cause).
 *
 * **This file's path is how a release knows a commit reads `live.json`** (`server/deploy/facts.ts`, D-971): a commit
 * without `server/db/live-config.ts` is refused, because from `hamrah-live` it would create an empty journal. Moving or
 * renaming this file means moving that check with it.
 */
export const LIVE_CONFIG_FILE = 'live.json'

export const LiveConfigSchema = z.strictObject({
  v: z.literal(1),
  /** His journal's folder, absolute: `C:\Forex Trading\hamrah-data` since item 00's move (D-973). */
  data_root: z.string().min(1),
})
export type LiveConfig = z.infer<typeof LiveConfigSchema>

/** The file's text, as a release (first) and `move-data.ps1` write it — one shape, one writer's format. */
export const liveConfigText = (dataRoot: string): string => `${JSON.stringify({ v: 1, data_root: dataRoot }, null, 2)}\n`

export class LiveConfigRefused extends Error {}

/** The two reads this needs, so the rules are tested without a file on disk. */
export interface LiveConfigIo {
  /** The file's text, or null when there is no such file. */
  readonly read: (file: string) => string | null
  readonly exists: (file: string) => boolean
}

export const NODE_IO: LiveConfigIo = {
  read: (file) => {
    try {
      return fs.readFileSync(file, 'utf8')
    } catch (cause: unknown) {
      if ((cause as NodeJS.ErrnoException).code === 'ENOENT') return null
      throw cause
    }
  },
  exists: (file) => fs.existsSync(file),
}

/** The checkout's `live.json`, checked — or null when it has none (a development tree). */
export function readLiveConfig(checkoutRoot: string, io: LiveConfigIo = NODE_IO): LiveConfig | null {
  const file = path.join(checkoutRoot, LIVE_CONFIG_FILE)
  const text = io.read(file)
  if (text === null) return null
  const refuse = (why: string): never => {
    throw new LiveConfigRefused(`${file} ${why} — refusing to guess which journal this checkout serves. scripts\\release.ps1 writes this file; run a release again.`)
  }
  let json: unknown
  try {
    json = JSON.parse(withoutBom(text))
  } catch {
    return refuse('is not JSON')
  }
  const parsed = LiveConfigSchema.safeParse(json)
  if (!parsed.success) return refuse(`is not { "v": 1, "data_root": "<folder>" }: ${parsed.error.issues[0]?.message ?? 'wrong shape'}`)
  const root = parsed.data.data_root
  if (!path.win32.isAbsolute(root) && !path.posix.isAbsolute(root)) return refuse(`names a relative folder (${root})`)
  if (!io.exists(path.join(root, 'hamrah.db'))) return refuse(`names ${root}, which holds no hamrah.db`)
  // After the move his journal is the sibling hamrah-data; a live.json put back from before it (`live.json.before-move`)
  // would name the development tree's data/ — which a `pnpm dev` there may have made again, empty (D-973, review M1).
  const moved = path.join(path.dirname(path.resolve(checkoutRoot)), LIVE_DATA_NAME)
  if (!samePath(root, moved) && io.exists(path.join(moved, 'hamrah.db'))) {
    return refuse(`names ${root}, but ${moved} holds his journal (scripts\\move-data.ps1). Going back from the move renames ${moved} aside first (scripts\\README.md, "Moving the data")`)
  }
  return parsed.data
}

/** The live checkout is the development tree's sibling, always (D-969): `release.ps1` and `install-startup.ps1` agree. */
export const LIVE_CHECKOUT_NAME = 'hamrah-live'

/** His journal's folder once `move-data.ps1` took it out of the development tree — the checkouts' sibling too (D-973). */
export const LIVE_DATA_NAME = 'hamrah-data'

/** One folder, named two ways — Windows paths compare without case. */
export function samePath(a: string, b: string): boolean {
  const norm = (p: string): string => (process.platform === 'win32' ? path.resolve(p).toLowerCase() : path.resolve(p))
  return norm(a) === norm(b)
}

/**
 * **A development tree never opens the journal the live checkout serves** (DEPLOY-1, D-969; data-integrity-reviewer S1).
 *
 * After the cut-over his journal was `hamrah-journal\data` — inside the development tree, where `<checkout>/data` still
 * points — and after the move it is `hamrah-data`, which `HAMRAH_DATA_ROOT` can still name. Without this, `pnpm dev`
 * there would run unreleased code on it, and the remedy its pending refusal prints,
 * `pnpm db:migrate`, would put an unreleased migration on it: the live journal then refuses as ahead, and a later
 * renumbered file would apply on top unseen. So a checkout that is NOT the live one (no `live.json` of its own) refuses
 * any journal its sibling `hamrah-live`'s `live.json` names, however it was reached — `<checkout>/data` or
 * `HAMRAH_DATA_ROOT`. Before the cut-over there is no such file, and nothing changes.
 *
 * The sibling's file is only read for the folder it names — never judged, and its journal never touched (a test run
 * reads it too). Compared as written and as resolved (a junction, an 8.3 name). **A sibling file that cannot be read**
 * says nothing about which folder it serves, so the folders it almost certainly does — this tree's own `data/` (before
 * the move) and the sibling `hamrah-data` (after it, D-973) — are refused then too (data-integrity-reviewer m-b): a
 * broken `live.json` downs the live journal, which is exactly when `pnpm dev` here would be tempting. Any other folder
 * (a scratch root, every test's) is not held up by it. Returns the sentence to print, or null.
 */
export function servedElsewhere(checkoutRoot: string, dataRoot: string, io: LiveConfigIo = NODE_IO): string | null {
  const sibling = siblingServes(checkoutRoot, io)
  if (sibling === null) return null
  const served = sibling.roots.some((root) => samePath(root, dataRoot) || samePath(realOr(root), realOr(dataRoot)))
  if (!served) return null
  return `
  Refusing to open this journal from a development tree.

  journal  ${dataRoot}
  served   from ${sibling.live} (its live.json${sibling.readable ? '' : ', which cannot be read'}) — his journal runs from there

  What a development tree holds reaches his journal only through a release, from this folder:

    powershell -ExecutionPolicy Bypass -File scripts\\release.ps1 <commit>

  To work here, give this checkout a journal of its own: set HAMRAH_DATA_ROOT=<a scratch folder>.
  Nothing has been opened.
`
}

/**
 * **What the sibling live checkout serves, as seen from a checkout that is not it** — null from the live checkout itself
 * and before the cut-over (no sibling `live.json`). Read for the folder only; an unreadable file stands for the folders
 * it almost certainly names (m-b): `<checkout>/data` before the move, the sibling `hamrah-data` after it.
 */
function siblingServes(checkoutRoot: string, io: LiveConfigIo): { live: string; roots: string[]; readable: boolean } | null {
  if (io.read(path.join(checkoutRoot, LIVE_CONFIG_FILE)) !== null) return null
  const parent = path.dirname(path.resolve(checkoutRoot))
  const live = path.join(parent, LIVE_CHECKOUT_NAME)
  const text = io.read(path.join(live, LIVE_CONFIG_FILE))
  if (text === null) return null
  let named: unknown
  try {
    named = (JSON.parse(withoutBom(text)) as { data_root?: unknown }).data_root
  } catch {
    named = undefined
  }
  return typeof named === 'string'
    ? { live, roots: [named], readable: true }
    : { live, roots: [path.join(checkoutRoot, 'data'), path.join(parent, LIVE_DATA_NAME)], readable: false }
}

/**
 * **His live journal as this checkout must see it — the folder(s) the sibling `live.json` names** (D-973); `[]` from the
 * live checkout. Before item 00 the guards knew only their checkout's default root, so from the development tree they
 * protected `data/` and not the `hamrah-data` the move puts his journal in.
 */
export function servedJournalRoots(checkoutRoot: string, io: LiveConfigIo = NODE_IO): string[] {
  return siblingServes(checkoutRoot, io)?.roots ?? []
}

export type DataRootSource = 'live.json' | 'checkout'

/** Where this checkout's journal is when `HAMRAH_DATA_ROOT` is unset, and which rule said so. */
export function defaultDataRootOf(checkoutRoot: string, io: LiveConfigIo = NODE_IO): { readonly root: string; readonly source: DataRootSource } {
  const live = readLiveConfig(checkoutRoot, io)
  return live === null ? { root: path.join(checkoutRoot, 'data'), source: 'checkout' } : { root: path.resolve(live.data_root), source: 'live.json' }
}

/**
 * **The live checkout serves the journal its `live.json` names — never one a shell's variable picked** (data-integrity-
 * reviewer N1). His journal is started by `install-startup.ps1 -Start` through `wscript`, which hands on the shell's
 * environment: a `HAMRAH_DATA_ROOT` left set from a development session would start HIS journal on 8787 on a scratch
 * folder — a day's entries where he never looks (D-059). So a WORK start in the live checkout refuses a data root other
 * than `live.json`'s. The simulator (SIM) has its own root by design; a test that names `live.json`'s own folder passes.
 */
export function liveRootOverridden(input: { source: DataRootSource; instance: 'WORK' | 'SIM'; dataRoot: string; liveRoot: string }): string | null {
  if (input.source !== 'live.json' || input.instance !== 'WORK' || samePath(input.dataRoot, input.liveRoot)) return null
  return `
  Refusing to start his journal on another folder.

  live.json  ${input.liveRoot}
  asked      ${input.dataRoot}   <- HAMRAH_DATA_ROOT is set in this environment

  The live checkout serves the journal live.json names, and only that one. Start it from a
  window where HAMRAH_DATA_ROOT is not set. Nothing has been opened.
`
}

/**
 * **A development tree beside a live checkout never CREATES a journal at its default root** (UX-8 item 01, the owner's
 * ruling on NOTE-1B's proposal, D-976). After the move (D-973) `<checkout>/data` holds nothing of his, so a `pnpm dev`
 * there made a new, empty journal — and if `live.json` were ever set aside by hand and `install-startup.ps1` run from
 * the development tree, that empty journal would start on 8787 in place of his (D-059's failure). Refused when the root
 * came from the checkout's default (no `HAMRAH_DATA_ROOT`, no `live.json` of its own), the checkout is not the live one,
 * a sibling `hamrah-live` exists, and no `hamrah.db` is there yet: a development journal already there still opens, and
 * every test, shard, SIM and scratch run names its root, so none of them meets this. Returns the sentence, or null.
 */
export function newDefaultJournalRefused(input: { checkoutRoot: string; source: DataRootSource; named: boolean; dataRoot: string }, io: LiveConfigIo = NODE_IO): string | null {
  if (input.named || input.source !== 'checkout') return null
  const live = path.join(path.dirname(path.resolve(input.checkoutRoot)), LIVE_CHECKOUT_NAME)
  if (samePath(input.checkoutRoot, live) || !io.exists(live)) return null
  if (io.exists(path.join(input.dataRoot, 'hamrah.db'))) return null
  return `
  Refusing to create a journal in a development tree.

  journal  ${input.dataRoot}   (the default root: HAMRAH_DATA_ROOT is not set)
  beside   ${live}   (his journal runs from there)

  A development tree beside a live checkout never makes a journal at its default root: an empty one here
  could be started in place of his (D-059).

  To work here, give this checkout a journal of its own: set HAMRAH_DATA_ROOT=<a scratch folder>.
  Nothing has been created.
`
}

/** A file saved by Notepad starts with a byte-order mark, which JSON.parse refuses. */
function withoutBom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text
}

/** The folder as the file system resolves it, or as written when it cannot (it does not exist). */
function realOr(folder: string): string {
  try {
    return fs.realpathSync.native(folder)
  } catch {
    return folder
  }
}

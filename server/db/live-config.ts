import fs from 'node:fs'
import path from 'node:path'

import { z } from 'zod'

/**
 * **Where a checkout's own journal is — `live.json`, or `<checkout>/data`** (DEPLOY-1, D-969).
 *
 * His journal runs from `C:\Forex Trading\hamrah-live`, a worktree detached at the last released commit, so nothing a
 * session leaves in the development tree — a new migration, half-written code — reaches it until he releases it. Its
 * database stays where it always was, `hamrah-journal\data`: one journal, never copied. The live checkout names that
 * folder in `live.json` at its root, a file `scripts/release.ps1` writes (gitignored, like `connector-python.txt`,
 * because it holds an absolute path of this machine's).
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
  /** His journal's folder, absolute: `C:\Forex Trading\hamrah-journal\data`. */
  data_root: z.string().min(1),
})
export type LiveConfig = z.infer<typeof LiveConfigSchema>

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
  return parsed.data
}

/** The live checkout is the development tree's sibling, always (D-969): `release.ps1` and `install-startup.ps1` agree. */
export const LIVE_CHECKOUT_NAME = 'hamrah-live'

/** One folder, named two ways — Windows paths compare without case. */
export function samePath(a: string, b: string): boolean {
  const norm = (p: string): string => (process.platform === 'win32' ? path.resolve(p).toLowerCase() : path.resolve(p))
  return norm(a) === norm(b)
}

/**
 * **A development tree never opens the journal the live checkout serves** (DEPLOY-1, D-969; data-integrity-reviewer S1).
 *
 * After the cut-over his journal is `hamrah-journal\data` — inside the development tree, where `<checkout>/data` still
 * points. Without this, `pnpm dev` there would run unreleased code on it, and the remedy its pending refusal prints,
 * `pnpm db:migrate`, would put an unreleased migration on it: the live journal then refuses as ahead, and a later
 * renumbered file would apply on top unseen. So a checkout that is NOT the live one (no `live.json` of its own) refuses
 * any journal its sibling `hamrah-live`'s `live.json` names, however it was reached — `<checkout>/data` or
 * `HAMRAH_DATA_ROOT`. Before the cut-over there is no such file, and nothing changes.
 *
 * The sibling's file is only read for the folder it names — never judged, and its journal never touched (a test run
 * reads it too). Compared as written and as resolved (a junction, an 8.3 name). **A sibling file that cannot be read**
 * says nothing about which folder it serves, so the one folder it almost certainly does — this tree's own `data/` — is
 * refused then too (data-integrity-reviewer m-b): a broken `live.json` downs the live journal, which is exactly when
 * `pnpm dev` here would be tempting. Any other folder (a scratch root, every test's) is not held up by it.
 * Returns the sentence to print, or null.
 */
export function servedElsewhere(checkoutRoot: string, dataRoot: string, io: LiveConfigIo = NODE_IO): string | null {
  if (io.read(path.join(checkoutRoot, LIVE_CONFIG_FILE)) !== null) return null
  const live = path.join(path.dirname(path.resolve(checkoutRoot)), LIVE_CHECKOUT_NAME)
  const text = io.read(path.join(live, LIVE_CONFIG_FILE))
  if (text === null) return null
  let named: unknown
  try {
    named = (JSON.parse(withoutBom(text)) as { data_root?: unknown }).data_root
  } catch {
    named = undefined
  }
  const served = typeof named === 'string'
    ? samePath(named, dataRoot) || samePath(realOr(named), realOr(dataRoot))
    : samePath(dataRoot, path.join(checkoutRoot, 'data'))
  if (!served) return null
  return `
  Refusing to open this journal from a development tree.

  journal  ${dataRoot}
  served   from ${live} (its live.json${typeof named === 'string' ? '' : ', which cannot be read'}) — his journal runs from there

  What a development tree holds reaches his journal only through a release, from this folder:

    powershell -ExecutionPolicy Bypass -File scripts\\release.ps1 <commit>

  To work here, give this checkout a journal of its own: set HAMRAH_DATA_ROOT=<a scratch folder>.
  Nothing has been opened.
`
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

import fs from 'node:fs'
import path from 'node:path'

import { z } from 'zod'

/**
 * **"Is the new code live?" — answerable from `/api/health` alone** (owner's request, day 22, D-308).
 *
 * Twice a session has believed a change was running when the process serving his journal had started
 * before it. The answer was always findable — a pid, a log line, a file time — and never in one place.
 * Now the server reports two identities, each read **once, at the moment it was loaded**, so neither can
 * describe the tree as it is now rather than as it was when this process took it:
 *
 * - `commit` — the commit the server's own source was at when the process started (it runs the `.ts`
 *   files directly, so this IS the server code it is running);
 * - `build` — the `dist/build.json` that `vite build` wrote beside the client it is serving, or null when
 *   no built client is served (`pnpm dev`, every test).
 *
 * **Plain file reads, no `git` subprocess** — nothing here can hang, prompt or fail differently on a
 * machine with git off the PATH. Null is "could not tell", never a guess. **A dirty tree is not reported**:
 * knowing that needs `git status`, and a commit that is accurate about what it names beats a flag that
 * would need a subprocess to be true. Compare `commit` with `git rev-parse HEAD`; if they match and the
 * tree was clean, it is the code he is looking at.
 */

/** The commit `HEAD` names in `repoRoot`, or null when there is no readable `.git`. */
export function readGitCommit(repoRoot: string): string | null {
  try {
    const gitDir = resolveGitDir(repoRoot)
    if (gitDir === null) return null
    const head = fs.readFileSync(path.join(gitDir, 'HEAD'), 'utf8').trim()
    if (isSha(head)) return head // detached
    const ref = /^ref: (.+)$/.exec(head)?.[1]
    if (ref === undefined) return null
    return readRef(commonDir(gitDir), ref)
  } catch {
    return null
  }
}

/** `.git` is a folder in a clone and a `gitdir:` file in a worktree. */
function resolveGitDir(repoRoot: string): string | null {
  const dotGit = path.join(repoRoot, '.git')
  if (!fs.existsSync(dotGit)) return null
  if (fs.statSync(dotGit).isDirectory()) return dotGit
  const pointer = /^gitdir: (.+)$/m.exec(fs.readFileSync(dotGit, 'utf8'))?.[1]?.trim()
  return pointer === undefined ? null : path.resolve(repoRoot, pointer)
}

/** A worktree keeps its branches in the main repository's folder, which `commondir` names. */
function commonDir(gitDir: string): string {
  const file = path.join(gitDir, 'commondir')
  return fs.existsSync(file) ? path.resolve(gitDir, fs.readFileSync(file, 'utf8').trim()) : gitDir
}

/** A loose ref file, else its line in `packed-refs`. */
function readRef(dir: string, ref: string): string | null {
  const loose = path.join(dir, ref)
  if (fs.existsSync(loose)) {
    const sha = fs.readFileSync(loose, 'utf8').trim()
    return isSha(sha) ? sha : null
  }
  const packed = path.join(dir, 'packed-refs')
  if (!fs.existsSync(packed)) return null
  for (const line of fs.readFileSync(packed, 'utf8').split(/\r?\n/)) {
    const [sha, name] = line.split(' ')
    if (name === ref && sha !== undefined && isSha(sha)) return sha
  }
  return null
}

function isSha(text: string): boolean {
  return /^[0-9a-f]{40}$/.test(text)
}

/** What `vite build` writes as `dist/build.json` (`vite.config.ts`'s `buildIdentity`). */
export const ClientBuildSchema = z.object({
  commit: z.string().regex(/^[0-9a-f]{40}$/).nullable(),
  built_at: z.iso.datetime({ offset: true }),
})
export type ClientBuild = z.infer<typeof ClientBuildSchema>

export const CLIENT_BUILD_FILE = 'build.json'

/** The served client's build identity, or null when there is none to read — never a half-read one. */
export function readClientBuild(clientRoot: string | null): ClientBuild | null {
  if (clientRoot === null) return null
  try {
    const parsed = ClientBuildSchema.safeParse(JSON.parse(fs.readFileSync(path.join(clientRoot, CLIENT_BUILD_FILE), 'utf8')))
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}

/** Both identities, as `/api/health` reports them — and the folder the code was loaded from. */
export interface BuildIdentity {
  /**
   * **The checkout this process runs from** (DEPLOY-1, D-969): `C:\Forex Trading\hamrah-live` for his journal once it is
   * released from there, the development tree for `pnpm dev`. The commit alone cannot say which — both can be on one.
   * Null where no process loaded code from a checkout (a test's app).
   */
  readonly root: string | null
  readonly commit: string | null
  readonly build: ClientBuild | null
}

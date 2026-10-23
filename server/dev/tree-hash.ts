import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

/**
 * **The git tree hash of the working copy as it is on disk — tracked and untracked, ignored files left out**
 * (VERIFY-RETRY, D-691).
 *
 * `pnpm verify --resume` trusts a stage's pass only for this exact hash, so it has to change when *any* file
 * that could change a result changes — a red-proof's unstaged edit, a new untracked test file — and stay put
 * for what a run writes itself: `data-e2e/`, `test-results/`, the marker cache in `node_modules/`. `.gitignore`
 * already says which files those are, so git decides, and three folders are excluded by name as well so that
 * a later `.gitignore` edit cannot quietly put his journal or a run's evidence into the hash.
 *
 * **A throwaway index, never his.** It starts as a copy of the real index (git's stat cache, so only changed
 * files are re-read), `git add -A` runs against it under `GIT_INDEX_FILE`, and `git write-tree` names the
 * result. The real index, its lock and the working copy are untouched; the only write into `.git` is the
 * blobs `write-tree` needs, which are ordinary loose objects. Once everything is committed this equals
 * `git rev-parse HEAD^{tree}` — the hash verify trusted can be checked against the commit that followed.
 *
 * A failure throws. A hash that cannot be computed means no marker can be trusted, never "probably unchanged".
 */
export const EXCLUDED_FROM_HASH = ['data', 'logs', 'test-results'] as const

function git(repoRoot: string, args: readonly string[], env: NodeJS.ProcessEnv = process.env): string {
  return execFileSync('git', [...args], { cwd: repoRoot, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
}

export function workingTreeHash(repoRoot: string, scratchDir: string): string {
  fs.mkdirSync(scratchDir, { recursive: true })
  /**
   * One fixed file, overwritten from the real index every time — so nothing is ever deleted (the one-caller
   * rule for removals, `permanent-delete.test.ts`) and a stale copy can never be read. Two verify runs at
   * once cannot share it: the preflight refuses the second, whose ports the first already holds (D-296).
   */
  const index = path.join(scratchDir, 'index')
  const real = path.resolve(repoRoot, git(repoRoot, ['rev-parse', '--git-path', 'index']).trim())

  const env = { ...process.env, GIT_INDEX_FILE: index }
  if (fs.existsSync(real)) fs.copyFileSync(real, index)
  else git(repoRoot, ['read-tree', '--empty'], env)
  git(repoRoot, ['add', '-A', '--', '.'], env)
  // Taken out of the throwaway index afterwards rather than excluded by pathspec: naming an ignored path in
  // `git add` — even as an exclusion — is an error, and in this repository all three are ignored.
  git(repoRoot, ['rm', '-r', '--cached', '--quiet', '--ignore-unmatch', '--', ...EXCLUDED_FROM_HASH], env)
  const tree = git(repoRoot, ['write-tree'], env).trim()
  if (!/^[0-9a-f]{40,64}$/.test(tree)) throw new Error(`git write-tree answered ${JSON.stringify(tree)}`)
  return tree
}

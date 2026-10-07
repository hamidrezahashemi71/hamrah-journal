import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { runPreflight } from './preflight.ts'
import { DEFAULT_SHARDS } from './test-ports.ts'

/**
 * **`pnpm verify:fast` — the tier for use while working, and for red-proofs.**
 *
 * The full chain is 612 seconds, and 586 of those are the e2e leg. Running it after every edit is what
 * made sessions slow; running nothing is what lets a red-proof be claimed without being seen. This is
 * the middle: the two whole-tree passes that are cheap anyway, plus the unit and integration tests that
 * actually cover what changed.
 *
 *     preflight            says what of his is running, and refuses only our own taken ports
 *     typecheck            7s   — whole program, because a type error anywhere is cheap to find
 *     lint                11s   — likewise
 *     vitest related      ~2s   — only the test files that import something in the diff
 *
 * **`pnpm verify` is still required once before every commit** (CLAUDE.md rule 13), and it is
 * unchanged. This is not a substitute for it and must never be reported as one.
 *
 * ## Why there is no e2e selection here
 *
 * The brief asked for "only the e2e specs that cover touched features". That needs a map from source
 * paths to spec files, and `scope-warden` cut it: a hand-maintained map is the thing that rots quietly,
 * and it would have been the one file in this change needing an edit every time a feature folder moved.
 *
 * The measurement is what settles it. Sharding takes the whole e2e suite from 586 seconds to roughly a
 * quarter of that, so selecting a subset would save a minute or two off a run that is now short enough
 * to ask for deliberately. `--e2e` runs all of it, sharded; `pnpm test:e2e:one <file>` runs one spec
 * through Playwright's own mechanism rather than a map of ours.
 */
const require_ = createRequire(import.meta.url)
const REPO_ROOT = fileURLToPath(new URL('../..', import.meta.url))
const VITEST_CLI = path.join(path.dirname(require_.resolve('vitest/package.json')), 'vitest.mjs')
const E2E_SHARDS = fileURLToPath(new URL('./e2e-shards.ts', import.meta.url))

/**
 * A step, run to completion, with its real exit code.
 *
 * `shell` is for `pnpm`, which on Windows is a `.cmd` that `spawn` will not find without one. It is
 * passed **only** for steps whose arguments are literals in this file. Everything carrying a filename —
 * the changed-file list handed to `vitest related` — goes through `process.execPath` with no shell, so
 * a path containing a space or an ampersand is an argument rather than syntax. This repository's own
 * folder is `C:\Forex Trading\hamrah-journal`.
 */
async function step(
  name: string,
  command: string,
  args: readonly string[],
  options: { shell?: boolean } = {},
): Promise<number> {
  console.log(`\nverify:fast — ${name}`)
  const started = Date.now()

  const code = await new Promise<number>((resolve) => {
    /**
     * In shell mode the whole command is one string. Passing an args array *and* `shell: true`
     * concatenates them unescaped and Node warns about it (DEP0190) — rightly, in general. Here the
     * parts are literals from this file, so joining them is exact; the point of the branch is that
     * anything variable never reaches a shell at all.
     */
    const child =
      options.shell === true
        ? spawn([command, ...args].join(' '), { cwd: REPO_ROOT, env: process.env, stdio: 'inherit', shell: true })
        : spawn(command, [...args], { cwd: REPO_ROOT, env: process.env, stdio: 'inherit' })

    child.on('exit', (exit) => {
      resolve(exit ?? 1)
    })
  })

  console.log(`verify:fast — ${name}: ${code === 0 ? 'ok' : `FAILED (exit ${String(code)})`} in ${String(Math.round((Date.now() - started) / 1000))}s`)
  return code
}

/**
 * What the diff touches: tracked changes against `HEAD` plus anything untracked and not ignored.
 *
 * `HEAD` rather than `--staged`, because a red-proof is an unstaged edit and that is the whole case
 * this exists for.
 */
export function changedFilesFrom(tracked: string, untracked: string): string[] {
  return [...tracked.split('\n'), ...untracked.split('\n')]
    .map((line) => line.trim())
    .filter((line) => line !== '')
    .filter((line) => line.endsWith('.ts') || line.endsWith('.tsx'))
}

async function gitLines(args: readonly string[]): Promise<string> {
  return new Promise<string>((resolve) => {
    let out = ''
    const child = spawn('git', [...args], { cwd: REPO_ROOT, stdio: ['ignore', 'pipe', 'ignore'] })
    child.stdout.on('data', (chunk: Buffer) => {
      out += chunk.toString()
    })
    child.on('exit', () => {
      resolve(out)
    })
  })
}

async function main(): Promise<void> {
  const withE2e = process.argv.includes('--e2e')

  const report = await runPreflight({ shards: withE2e ? DEFAULT_SHARDS : 1 })
  console.log('preflight —')
  for (const line of report.lines) console.log(line)
  if (!report.ok) {
    console.error('\n  preflight refused this run. Nothing of his was touched.\n')
    process.exitCode = 1
    return
  }

  for (const name of ['typecheck', 'lint'] as const) {
    const code = await step(name, 'pnpm', [name], { shell: true })
    if (code !== 0) {
      process.exitCode = code
      return
    }
  }

  const changed = changedFilesFrom(
    await gitLines(['diff', '--name-only', 'HEAD']),
    await gitLines(['ls-files', '--others', '--exclude-standard']),
  )

  if (changed.length === 0) {
    console.log('\nverify:fast — nothing changed, so there is nothing related to run')
  } else {
    console.log(`\nverify:fast — ${String(changed.length)} changed file(s); running the tests related to them`)
    const code = await step('vitest related', process.execPath, [VITEST_CLI, 'related', '--run', ...changed])
    if (code !== 0) {
      process.exitCode = code
      return
    }
  }

  if (withE2e) {
    const code = await step('e2e (all shards)', process.execPath, [E2E_SHARDS])
    if (code !== 0) {
      process.exitCode = code
      return
    }
  }

  console.log(
    '\nverify:fast — green.' +
      (withE2e ? '' : ' e2e was NOT run; add --e2e, or run the full `pnpm verify` before committing.'),
  )
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main()
}

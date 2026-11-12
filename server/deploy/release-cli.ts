import { spawn, type ChildProcess, type StdioOptions } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'

import { readLiveConfig } from '../db/live-config.ts'
import { releaseLayout } from './layout.ts'
import { release, type ReleaseEffects } from './release.ts'

/**
 * **`scripts\release.ps1 <commit> [-AllowOpenPositions]`, the process** (DEPLOY-1, D-971) — run by him, from the
 * development folder, never by a session (CLAUDE.md rules 18 and 19). The decisions are `release.ts`'s; this file only
 * binds them to the real commands, which are built by `commandsFor` so a test can read them without running one.
 */
export interface Command {
  readonly file: string
  readonly args: readonly string[]
  readonly cwd: string
  /** `pnpm` is a `.cmd` on Windows, which only a shell runs. */
  readonly shell: boolean
}

export function commandsFor(liveRoot: string, node: string = process.execPath) {
  const installStartup = (args: readonly string[]): Command => ({
    file: 'powershell',
    args: ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(liveRoot, 'scripts', 'install-startup.ps1'), ...args],
    cwd: liveRoot,
    shell: false,
  })
  return {
    stop: installStartup(['-Stop']),
    /** Until a release came up healthy from it: both shortcuts re-pointed at the live checkout, the Python pinned there, both started. */
    startRepointing: installStartup([]),
    start: installStartup(['-Start']),
    install: { file: 'pnpm', args: ['install', '--frozen-lockfile'], cwd: liveRoot, shell: true } satisfies Command,
    build: { file: 'pnpm', args: ['build'], cwd: liveRoot, shell: true } satisfies Command,
    migrate: (journal: 'work' | 'sim'): Command => ({
      file: node,
      args: ['server/db/migrate-cli.ts', ...(journal === 'sim' ? ['--journal', 'sim'] : [])],
      cwd: liveRoot,
      shell: false,
    }),
  }
}

/** Run one command; its output shown as it comes, and kept when `keep` is asked. A non-zero exit throws. Shared with `move-data-cli.ts`. */
export function run(command: Command, env: NodeJS.ProcessEnv, keep = false): Promise<string> {
  return new Promise((resolve, reject) => {
    const stdio: StdioOptions = keep ? ['ignore', 'pipe', 'pipe'] : 'inherit'
    // A shell takes one command line (Node 24 warns, DEP0190, on arguments beside `shell`); these hold no spaces.
    const child: ChildProcess = command.shell
      ? spawn([command.file, ...command.args].join(' '), { cwd: command.cwd, env, shell: true, stdio })
      : spawn(command.file, [...command.args], { cwd: command.cwd, env, stdio })
    let output = ''
    const collect = (chunk: Buffer): void => {
      output += chunk.toString()
      process.stdout.write(chunk)
    }
    child.stdout?.on('data', collect)
    child.stderr?.on('data', collect)
    child.on('error', reject)
    child.on('exit', (code) => {
      if (code === 0) resolve(output)
      else reject(new Error(`${path.basename(command.file)} ${command.args.join(' ')} exited with ${String(code)}${keep ? `:\n${output}` : ''}`))
    })
  })
}

function realEffects(env: NodeJS.ProcessEnv): ReleaseEffects {
  return {
    stop: async (live) => { await run(commandsFor(live).stop, env) },
    install: async (live) => { await run(commandsFor(live).install, env) },
    build: async (live) => { await run(commandsFor(live).build, env) },
    migrate: (live, journal) => run(commandsFor(live).migrate(journal), env, true),
    start: async (live, repoint) => { await run(repoint ? commandsFor(live).startRepointing : commandsFor(live).start, env) },
  }
}

const DEV_ROOT = path.resolve(fileURLToPath(new URL('../..', import.meta.url)))

export async function main(argv: readonly string[]): Promise<number> {
  let commitish: string | undefined
  let allowOpen = false
  let check = false
  try {
    const parsed = parseArgs({ args: [...argv], options: { 'allow-open-positions': { type: 'boolean' }, check: { type: 'boolean' } }, allowPositionals: true, strict: true })
    commitish = parsed.positionals.length === 1 ? parsed.positionals[0] : undefined
    allowOpen = parsed.values['allow-open-positions'] === true
    check = parsed.values.check === true
  } catch (cause: unknown) {
    console.error(cause instanceof Error ? cause.message : String(cause))
  }
  if (commitish === undefined) {
    console.error('usage: scripts\\release.ps1 <commit> [-AllowOpenPositions] [-Check]')
    return 1
  }
  if (readLiveConfig(DEV_ROOT) !== null) {
    console.error(`release runs from the development folder, not from the live checkout ${DEV_ROOT}.`)
    return 1
  }
  let layout
  try {
    layout = releaseLayout(DEV_ROOT, process.env) // reads hamrah-live\live.json for his journal (D-973)
  } catch (cause: unknown) {
    console.error(`release — REFUSED: ${cause instanceof Error ? cause.message : String(cause)}\n  Nothing was stopped or changed.`)
    return 1
  }
  return release({ commitish, allowOpen, check }, layout, realEffects(layout.childEnv), (line) => { console.log(line) })
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await main(process.argv.slice(2))
}

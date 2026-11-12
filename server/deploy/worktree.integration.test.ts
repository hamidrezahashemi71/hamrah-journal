import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { liveRootOf } from './layout.ts'

/**
 * **The live checkout survives what a session does to the development tree** (DEPLOY-1, D-969): `git stash -u`,
 * `git checkout` of another commit and branch, `git clean -fdx`. A scratch repository and its sibling worktree, made
 * the way `release.ps1` makes `hamrah-live` (`git worktree add --detach`), in a temp folder — never this repository.
 *
 * What keeps it: the worktree is a SIBLING (so no clean of the main tree reaches into it), and DETACHED (so no branch
 * operation in the main tree is refused or moves it). Its ignored files — the build, the dependencies, `live.json` —
 * are its own and outlive everything below.
 */
let root: string
let dev: string
let live: string
let released: string

const git = (cwd: string, ...args: string[]): string =>
  execFileSync('git', ['-c', 'user.name=scratch', '-c', 'user.email=scratch@example.invalid', '-c', 'core.autocrlf=false', ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
const write = (file: string, text: string): void => {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, text)
}

beforeAll(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-worktree-'))
  dev = path.join(root, 'hamrah-journal')
  live = liveRootOf(dev)
  fs.mkdirSync(dev)
  git(dev, 'init', '--quiet', '--initial-branch=master')
  write(path.join(dev, '.gitignore'), 'node_modules\ndist\n/live.json\ndata/\n')
  write(path.join(dev, 'server', 'main.ts'), 'export const version = 1\n')
  git(dev, 'add', '-A')
  git(dev, 'commit', '--quiet', '-m', 'released')
  released = git(dev, 'rev-parse', 'HEAD')
  write(path.join(dev, 'server', 'main.ts'), 'export const version = 2\n')
  git(dev, 'commit', '--quiet', '-am', 'development')

  git(dev, 'worktree', 'add', '--quiet', '--detach', live, released)
  write(path.join(live, 'dist', 'index.html'), '<!doctype html>')
  write(path.join(live, 'node_modules', '.modules.yaml'), 'x')
  write(path.join(live, 'live.json'), '{"v":1}')
})

afterAll(() => {
  fs.rmSync(root, { recursive: true, force: true })
})

/** Everything about the live checkout that matters to his journal, read the same way every time. */
const liveState = (): unknown => ({
  head: git(live, 'rev-parse', 'HEAD'),
  main: fs.readFileSync(path.join(live, 'server', 'main.ts'), 'utf8'),
  ignored: ['dist/index.html', 'node_modules/.modules.yaml', 'live.json'].map((file) => fs.existsSync(path.join(live, file))),
  status: git(live, 'status', '--porcelain'),
})

describe('the live checkout, beside a development tree a session is working in', () => {
  const expected = (): unknown => ({ head: released, main: 'export const version = 1\n', ignored: [true, true, true], status: '' })

  it('starts at the released commit, clean, with its own build and dependencies', () => {
    expect(liveState()).toEqual(expected())
  })

  it('survives git stash -u in the development tree', () => {
    write(path.join(dev, 'server', 'main.ts'), 'export const version = 3\n')
    write(path.join(dev, 'server', 'db', 'migrations', '0999_dev_only.sql'), 'CREATE TABLE x (id INTEGER);\n')
    git(dev, 'stash', 'push', '--include-untracked', '--quiet')
    expect(liveState()).toEqual(expected())
  })

  it('survives git checkout of another commit and of a new branch in the development tree', () => {
    git(dev, 'checkout', '--quiet', released)
    git(dev, 'checkout', '--quiet', '-b', 'feature')
    git(dev, 'checkout', '--quiet', 'master')
    expect(liveState()).toEqual(expected())
  })

  it('survives git clean -fdx in the development tree — ignored files included', () => {
    write(path.join(dev, 'dist', 'index.html'), 'dev build')
    write(path.join(dev, 'scratch.txt'), 'untracked')
    git(dev, 'clean', '-fdxq')
    expect(fs.existsSync(path.join(dev, 'scratch.txt'))).toBe(false)
    expect(liveState()).toEqual(expected())
  })
})

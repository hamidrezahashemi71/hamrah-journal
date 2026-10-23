import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { workingTreeHash } from './tree-hash.ts'
import { fileMarkers } from './verify-markers.ts'

/**
 * **The key every pass is filed under must move on any change that could change a result — and on nothing
 * a run writes itself** (VERIFY-RETRY, D-691). A real git repository in a temporary folder, so this is git's
 * own behaviour being asserted, not a description of it.
 */
let repo = ''
let cache = ''

const git = (...args: string[]): string => execFileSync('git', args, { cwd: repo, encoding: 'utf8' }).trim()
const write = (relative: string, text: string): void => {
  fs.mkdirSync(path.dirname(path.join(repo, relative)), { recursive: true })
  fs.writeFileSync(path.join(repo, relative), text)
}
const hash = (): string => workingTreeHash(repo, cache)

beforeEach(() => {
  repo = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-tree-hash-'))
  cache = path.join(repo, 'node_modules', '.cache', 'hamrah-verify')
  git('init', '--quiet')
  git('config', 'user.email', 'test@example.invalid')
  git('config', 'user.name', 'test')
  git('config', 'core.autocrlf', 'false')
  // Like the real `.gitignore`: a run's own output is ignored. `data/`, `logs/`, `test-results/` are
  // deliberately NOT listed, so the exclusions in `tree-hash.ts` are what keeps them out.
  write('.gitignore', 'node_modules/\ndata-e2e/\n')
  write('src/a.ts', 'export const a = 1\n')
  git('add', '-A')
  git('commit', '--quiet', '-m', 'start')
})

afterEach(() => {
  fs.rmSync(repo, { recursive: true, force: true })
})

describe('the working-copy tree hash', () => {
  it('is the committed tree when nothing has changed', () => {
    expect(hash()).toBe(git('rev-parse', 'HEAD^{tree}'))
  })

  it('moves when a tracked file is edited, and comes back when the edit is undone', () => {
    const before = hash()
    write('src/a.ts', 'export const a = 2\n')
    expect(hash()).not.toBe(before)
    write('src/a.ts', 'export const a = 1\n')
    expect(hash()).toBe(before)
  })

  it('moves when an untracked file appears — a new test file counts before it is staged', () => {
    const before = hash()
    write('src/new.test.ts', 'it.todo("x")\n')
    expect(hash()).not.toBe(before)
  })

  it('moves when a tracked file is deleted', () => {
    const before = hash()
    fs.rmSync(path.join(repo, 'src/a.ts'))
    expect(hash()).not.toBe(before)
  })

  it('does not move for what a run writes: data/, logs/, test-results/, data-e2e/, the marker cache', () => {
    const before = hash()
    write('data/hamrah.db', 'his journal')
    write('logs/journal-server.log', 'a line')
    write('test-results/trace.zip', 'evidence')
    write('data-e2e/s1/hamrah.db', 'a shard journal')
    fileMarkers(path.join(cache, 'passes.json')).record(before, 'unit')
    expect(hash()).toBe(before)
  })

  it('works, and still ignores them, when the three folders are in .gitignore as they are in this repository', () => {
    write('.gitignore', 'node_modules/\ndata-e2e/\ndata/\n/logs/\ntest-results/\n')
    const before = hash()
    write('data/hamrah.db', 'his journal')
    write('logs/journal-server.log', 'a line')
    write('test-results/trace.zip', 'evidence')
    expect(hash()).toBe(before)
  })

  it('works before the first commit, from an index that does not exist yet', () => {
    fs.rmSync(path.join(repo, '.git', 'index'))
    expect(hash()).toMatch(/^[0-9a-f]{40}$/)
  })

  it('leaves the real index and the staging area exactly as they were', () => {
    write('src/a.ts', 'export const a = 3\n')
    write('src/untracked.ts', 'x\n')
    const index = path.join(repo, '.git', 'index')
    // `git status` refreshes the index's stat cache itself, so it is asked first and the bytes read after it.
    const statusBefore = git('status', '--porcelain')
    const indexBefore = fs.readFileSync(index)
    hash()
    expect(fs.readFileSync(index).equals(indexBefore)).toBe(true)
    expect(git('status', '--porcelain')).toBe(statusBefore)
  })
})

describe('the pass file', () => {
  it('trusts a pass for its own tree only, and the first pass of a new tree replaces the old ones', () => {
    const markers = fileMarkers(path.join(cache, 'passes.json'))
    const first = hash()
    markers.record(first, 'lint')
    markers.record(first, 'unit')
    write('src/a.ts', 'export const a = 4\n')
    const second = hash()
    expect(markers.passed(first)).toEqual(new Set(['lint', 'unit']))
    expect(markers.passed(second)).toEqual(new Set())
    markers.record(second, 'typecheck')
    expect(markers.passed(second)).toEqual(new Set(['typecheck']))
    expect(markers.passed(first)).toEqual(new Set())
  })

  it('trusts nothing when the file is damaged', () => {
    const file = path.join(cache, 'passes.json')
    fs.mkdirSync(cache, { recursive: true })
    fs.writeFileSync(file, '{"tree": ')
    expect(fileMarkers(file).passed(hash())).toEqual(new Set())
  })

  it('refuses a key that is not a tree hash', () => {
    expect(() => fileMarkers(path.join(cache, 'passes.json')).record('../../data', 'unit')).toThrow(/not a tree hash/)
  })
})

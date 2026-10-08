import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { readClientBuild, readGitCommit } from './build-id.ts'

/**
 * **What `/api/health` reports as the running code** (D-308) — read from files, so each layout git can
 * leave on disk is built here by hand and read back. A reader that guessed would be worse than none:
 * "is the new code live?" answered wrongly is how a session acts on the old one.
 */
const SHA = 'a'.repeat(40)
const OTHER = 'b'.repeat(40)
let root: string

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'build-id-'))
})
afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true })
})

function write(relative: string, text: string): void {
  fs.mkdirSync(path.dirname(path.join(root, relative)), { recursive: true })
  fs.writeFileSync(path.join(root, relative), text)
}

describe('readGitCommit', () => {
  it('follows HEAD to a loose branch ref', () => {
    write('.git/HEAD', 'ref: refs/heads/master\n')
    write('.git/refs/heads/master', `${SHA}\n`)
    expect(readGitCommit(root)).toBe(SHA)
  })

  it('finds a branch that has been packed', () => {
    write('.git/HEAD', 'ref: refs/heads/master\n')
    write('.git/packed-refs', `# pack-refs with: peeled fully-peeled sorted\n${OTHER} refs/heads/other\n${SHA} refs/heads/master\n`)
    expect(readGitCommit(root)).toBe(SHA)
  })

  it('reads a detached HEAD as the commit itself', () => {
    write('.git/HEAD', `${SHA}\n`)
    expect(readGitCommit(root)).toBe(SHA)
  })

  it('follows a worktree’s gitdir pointer to the main repository’s refs', () => {
    write('main/.git/refs/heads/feature', `${SHA}\n`)
    write('main/.git/worktrees/wt/HEAD', 'ref: refs/heads/feature\n')
    write('main/.git/worktrees/wt/commondir', '../..\n')
    write('wt/.git', `gitdir: ${path.join(root, 'main/.git/worktrees/wt')}\n`)
    expect(readGitCommit(path.join(root, 'wt'))).toBe(SHA)
  })

  it('says null — not a guess — with no repository, or a ref that is not a commit', () => {
    expect(readGitCommit(root)).toBeNull()
    write('.git/HEAD', 'ref: refs/heads/master\n')
    write('.git/refs/heads/master', 'not a sha\n')
    expect(readGitCommit(root)).toBeNull()
  })

  it('reads this repository', () => {
    expect(readGitCommit(path.resolve(import.meta.dirname, '..'))).toMatch(/^[0-9a-f]{40}$/)
  })
})

describe('readClientBuild', () => {
  it('reads what the build wrote', () => {
    write('dist/build.json', JSON.stringify({ commit: SHA, built_at: '2026-10-08T12:00:00+03:30' }))
    expect(readClientBuild(path.join(root, 'dist'))).toEqual({ commit: SHA, built_at: '2026-10-08T12:00:00+03:30' })
  })

  it('is null with no client served, no file, or a file that is not a build identity', () => {
    expect(readClientBuild(null)).toBeNull()
    expect(readClientBuild(path.join(root, 'dist'))).toBeNull()
    write('dist/build.json', JSON.stringify({ commit: 'HEAD' }))
    expect(readClientBuild(path.join(root, 'dist'))).toBeNull()
  })
})

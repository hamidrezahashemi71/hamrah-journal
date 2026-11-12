import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ResetRefused } from './e2e-root.ts'
import { dataPathsOf } from './paths.ts'
import { resetDataRoot, type Confirm } from './reset.ts'

/**
 * `pnpm db:reset` refuses his journal (14, D-202).
 *
 * **Every case here injects the journal as a temp folder** holding a sentinel database, a screenshot and a backup.
 * A broken guard therefore destroys the sentinel — which is what the refusals assert survives — and never `data/`.
 */
let scratch: string
let journal: string
let files: ReturnType<typeof dataPathsOf>

const SENTINEL = 'not a database, and it must still be here'

function sentinelIntact(root: string): boolean {
  const { dbFile, mediaRoot } = dataPathsOf(root)
  return (
    fs.existsSync(dbFile) &&
    fs.readFileSync(dbFile, 'utf8') === SENTINEL &&
    fs.existsSync(path.join(mediaRoot, 'shot.png'))
  )
}

function seed(root: string): void {
  const paths = dataPathsOf(root)
  fs.mkdirSync(path.join(paths.mediaRoot), { recursive: true })
  fs.mkdirSync(path.join(paths.backupsRoot, '2026-09-16'), { recursive: true })
  fs.writeFileSync(paths.dbFile, SENTINEL)
  fs.writeFileSync(path.join(paths.mediaRoot, 'shot.png'), 'png')
  fs.writeFileSync(path.join(paths.backupsRoot, '2026-09-16', 'journal.json'), '{}')
}

const noTerminal: Confirm = () => Promise.resolve(null)

beforeEach(() => {
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-dbreset-'))
  journal = path.join(scratch, 'data')
  files = dataPathsOf(journal)
  seed(journal)
})

afterEach(() => {
  fs.rmSync(scratch, { recursive: true, force: true })
})

describe('db:reset with nothing set', () => {
  it.each([
    ['unset', {}],
    ['blank', { HAMRAH_DATA_ROOT: '  ' }],
  ])('refuses when the variable is %s, deletes nothing, and names the journal', async (_label, env) => {
    const confirm = vi.fn(noTerminal)
    await expect(resetDataRoot({ env, journalRoot: journal, confirm })).rejects.toThrow(ResetRefused)
    await expect(resetDataRoot({ env, journalRoot: journal, confirm })).rejects.toThrow(journal)
    expect(sentinelIntact(journal)).toBe(true)
    // Refused before anything was asked: a default is never a question.
    expect(confirm).not.toHaveBeenCalled()
  })
})

describe('db:reset pointed at the journal', () => {
  it.each([
    ['the journal', () => journal],
    ['the journal with a redundant step', () => path.join(journal, '..', 'data')],
    ['a folder inside it', () => path.join(files.backupsRoot, '2026-09-16')],
  ])('refuses %s when there is no terminal to confirm at', async (_label, root) => {
    await expect(
      resetDataRoot({ env: { HAMRAH_DATA_ROOT: root() }, journalRoot: journal, confirm: noTerminal }),
    ).rejects.toThrow(ResetRefused)
    expect(sentinelIntact(journal)).toBe(true)
  })

  /**
   * **A junction onto the journal is the journal** (`data-integrity-reviewer`, 14). The name says scratch; only the
   * real path says otherwise — so this is the case the real-path comparison exists for, and nothing else reaches it.
   */
  it('refuses a junction that points at the journal, whatever it is called', async () => {
    const junction = path.join(scratch, 'looks-like-scratch')
    fs.symlinkSync(journal, junction, 'junction')
    const confirm = vi.fn(noTerminal)

    await expect(
      resetDataRoot({ env: { HAMRAH_DATA_ROOT: junction }, journalRoot: journal, confirm }),
    ).rejects.toThrow(ResetRefused)
    expect(confirm, 'it was recognised as the journal and asked about').toHaveBeenCalledTimes(1)
    expect(sentinelIntact(journal)).toBe(true)
  })

  it.each([
    ['yes', () => 'yes'],
    ['an empty line', () => ''],
    ['a different folder', () => path.join(scratch, 'other')],
  ])('refuses when the person types %s', async (_label, typed) => {
    await expect(
      resetDataRoot({ env: { HAMRAH_DATA_ROOT: journal }, journalRoot: journal, confirm: () => Promise.resolve(typed()) }),
    ).rejects.toThrow(/did not match/)
    expect(sentinelIntact(journal)).toBe(true)
  })

  it('resets it when the full path is typed — and leaves the backups where they were', async () => {
    const report = await resetDataRoot({
      env: { HAMRAH_DATA_ROOT: journal },
      journalRoot: journal,
      confirm: () => Promise.resolve(`  ${journal}  `),
    })
    expect(report.applied.length).toBeGreaterThan(0)
    expect(fs.readdirSync(files.mediaRoot)).toEqual([])
    expect(fs.existsSync(path.join(files.backupsRoot, '2026-09-16', 'journal.json'))).toBe(true)
  })
})

/**
 * **His journal outside the development tree** (item 00, D-973): `hamrah-data`, named by `hamrah-live\live.json`. Not
 * this tree's default root, so before D-973 it passed as a scratch folder and was wiped with no question at all.
 */
describe('db:reset pointed at the journal his live checkout serves', () => {
  it.each([
    ['the folder live.json names', () => path.join(scratch, 'hamrah-data')],
    ['a folder inside it', () => path.join(scratch, 'hamrah-data', 'backups')],
  ])('refuses %s outright — even with its full path typed — and asks nothing', async (_label, root) => {
    const his = path.join(scratch, 'hamrah-data')
    seed(his)
    const confirm = vi.fn(() => Promise.resolve(root()))
    await expect(
      resetDataRoot({ env: { HAMRAH_DATA_ROOT: root() }, journalRoot: journal, servedRoots: [his], confirm }),
    ).rejects.toThrow(/his live checkout serves/)
    expect(confirm).not.toHaveBeenCalled()
    expect(sentinelIntact(his)).toBe(true)
  })

  it('refuses his old folder after the move — data.moved-<day> in the checkout, his to delete (review m6)', async () => {
    const old = path.join(scratch, 'data.moved-2026-11-13')
    seed(old)
    const confirm = vi.fn(() => Promise.resolve(old))
    await expect(
      resetDataRoot({ env: { HAMRAH_DATA_ROOT: old }, journalRoot: journal, servedRoots: [], checkoutRoot: scratch, confirm }),
    ).rejects.toThrow(/its old folder after the move/)
    expect(confirm).not.toHaveBeenCalled()
    expect(sentinelIntact(old)).toBe(true)
  })
})

describe('db:reset pointed at a scratch folder', () => {
  it('resets it without asking, and leaves the journal alone', async () => {
    const other = path.join(scratch, 'scratch-root')
    seed(other)
    const confirm = vi.fn(noTerminal)

    const report = await resetDataRoot({ env: { HAMRAH_DATA_ROOT: other }, journalRoot: journal, confirm })

    expect(report.dbFile).toBe(dataPathsOf(other).dbFile)
    expect(sentinelIntact(other)).toBe(false)
    expect(sentinelIntact(journal)).toBe(true)
    expect(confirm).not.toHaveBeenCalled()
  })

  it('treats a sibling with a similar name as a scratch folder, not the journal', async () => {
    const sibling = path.join(scratch, 'data-old')
    const confirm = vi.fn(noTerminal)
    await resetDataRoot({ env: { HAMRAH_DATA_ROOT: sibling }, journalRoot: journal, confirm })
    expect(confirm).not.toHaveBeenCalled()
    expect(sentinelIntact(journal)).toBe(true)
  })
})

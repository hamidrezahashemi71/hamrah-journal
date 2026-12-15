import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ALWAYS, judgeFolder, listStateFiles, ownName, READ_CAP_BYTES, readCapped, readyFolder, ScanFolderRefused, writeWhole } from './files.ts'

/**
 * **H7 — the snapshot's folder and files on disk** (SCAN-1 commit 4, D-1194; the plan's §3.2): the folder judged on every
 * use, by its real path, inside the export root and outside every journal folder, never a link; exact names; regular files
 * only; the read cap on the opened handle; no state file over the cap; the switch asked right before a rename; never a
 * delete. Every case in its own temporary folders.
 *
 * Red-proofed against this file alone: a link followed (the folder's `lstat` made a `stat`); a folder outside the export
 * root accepted (the real-path check dropped); a journal folder accepted (`refuseJournalFolder` dropped); the cap applied
 * to a stat's size and not to the handle's bytes.
 */
let scratch: string
let journal: string
let root: string
const links: string[] = []

beforeEach(() => {
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-scan-files-'))
  journal = path.join(scratch, 'journal')
  root = path.join(scratch, 'exports')
  fs.mkdirSync(journal)
  fs.mkdirSync(root)
})
afterEach(() => {
  vi.restoreAllMocks()
  for (const link of links.splice(0)) fs.unlinkSync(link) // the links first, so no delete ever follows one
  fs.rmSync(scratch, { recursive: true, force: true })
})

function junction(target: string, at: string): void {
  fs.mkdirSync(target, { recursive: true })
  fs.symlinkSync(target, at, 'junction')
  links.push(at)
}

describe('the folder', () => {
  it('is <export root>\\scan, judged without being made, then made by readyFolder and judged again', async () => {
    expect(judgeFolder(root, [journal])).toBe(path.join(root, 'scan'))
    expect(fs.existsSync(path.join(root, 'scan'))).toBe(false)
    expect(await readyFolder(root, [journal])).toBe(path.join(root, 'scan'))
    expect(fs.statSync(path.join(root, 'scan')).isDirectory()).toBe(true)
  })

  it('is refused inside a journal folder — by its path, and by its real path through a junction', () => {
    expect(() => judgeFolder(path.join(journal, 'exports'), [journal])).toThrow(/inside the journal/)
    junction(path.join(journal, 'inner'), path.join(scratch, 'looks-like-exports'))
    expect(() => judgeFolder(path.join(scratch, 'looks-like-exports'), [journal])).toThrow(/inside the journal/)
    // Any of the roots handed in: the default's and the served ones are guarded as this journal's is.
    expect(() => judgeFolder(path.join(journal, 'exports'), [path.join(scratch, 'other'), journal])).toThrow(ScanFolderRefused)
  })

  it('is refused when its real path leaves the export root — a junction named scan onto another folder', () => {
    junction(path.join(scratch, 'elsewhere'), path.join(root, 'scan'))
    expect(() => judgeFolder(root, [journal])).toThrow(/is not inside .* by its real path/)
  })

  it('is refused when it is a link, even onto a folder inside the export root, and when it is a file', () => {
    junction(path.join(root, 'inner'), path.join(root, 'scan'))
    expect(() => judgeFolder(root, [journal])).toThrow(/is not a folder of its own/)
    fs.unlinkSync(path.join(root, 'scan'))
    links.splice(0)
    fs.writeFileSync(path.join(root, 'scan'), 'a file')
    expect(() => judgeFolder(root, [journal])).toThrow(/is not a folder of its own/)
  })
})

describe('its files', () => {
  let folder: string
  beforeEach(async () => { folder = await readyFolder(root, [journal]) })

  it('are its three names only', () => {
    expect(ownName('state_53270668_XAUUSD.json')).toBe('state_53270668_XAUUSD.json')
    expect(ownName('bars_53270668_XAUUSD.csv')).toBe('bars_53270668_XAUUSD.csv')
    expect(ownName('FORMAT.md')).toBe('FORMAT.md')
    for (const name of ['state_53270668_XAUUSD.json.tmp', '..\\state_1_X.json', 'state_0_X.json', 'hamrah.db', 'state_1_xauusd.json']) {
      expect(() => ownName(name), name).toThrow(ScanFolderRefused)
    }
  })

  it('are written beside, then renamed — and the switch is asked right before the rename', async () => {
    const name = 'state_53270668_XAUUSD.json'
    expect(await writeWhole(folder, name, '{"a":1}\n', ALWAYS)).toBe('written')
    let asked = 0
    expect(await writeWhole(folder, name, '{"a":2}\n', () => { asked += 1; return false })).toBe('withheld')
    expect(asked).toBe(1)
    expect(fs.readFileSync(path.join(folder, name), 'utf8')).toBe('{"a":1}\n')
    expect(await listStateFiles(folder)).toEqual([name])
  })

  it('empties a .tmp a refused rename left, and writes it whole again', async () => {
    const name = 'state_53270668_XAUUSD.json'
    fs.writeFileSync(path.join(folder, `${name}.tmp`), 'a much longer text a refused rename left behind\n')
    expect(await writeWhole(folder, name, '{}\n', ALWAYS)).toBe('written')
    expect(fs.readFileSync(path.join(folder, name), 'utf8')).toBe('{}\n')
  })

  it('answers refused when the rename is refused, and the old file stands', async () => {
    const name = 'bars_53270668_XAUUSD.csv'
    await writeWhole(folder, name, 'old\n', ALWAYS)
    vi.spyOn(fs.promises, 'rename').mockRejectedValueOnce(Object.assign(new Error('held by Excel'), { code: 'EPERM' }))
    expect(await writeWhole(folder, name, 'new\n', ALWAYS)).toBe('refused')
    expect(fs.readFileSync(path.join(folder, name), 'utf8')).toBe('old\n')
  })

  it('are never written through a link, onto a folder, or onto a file with a second name — target or .tmp', async () => {
    const name = 'state_53270668_XAUUSD.json'
    junction(path.join(scratch, 'outside'), path.join(folder, name))
    await expect(writeWhole(folder, name, '{}\n', ALWAYS)).rejects.toThrow(/is not a plain file/)
    await expect(readCapped(folder, name)).rejects.toThrow(/is not a plain file/)
    expect(fs.readdirSync(path.join(scratch, 'outside'))).toEqual([])

    const other = 'state_53270668_US30.json'
    fs.writeFileSync(path.join(scratch, 'his.txt'), 'his')
    fs.linkSync(path.join(scratch, 'his.txt'), path.join(folder, other))
    await expect(writeWhole(folder, other, '{}\n', ALWAYS)).rejects.toThrow(/is not a plain file/)
    expect(fs.readFileSync(path.join(scratch, 'his.txt'), 'utf8')).toBe('his')

    const third = 'bars_53270668_XAUUSD.csv'
    fs.mkdirSync(path.join(folder, `${third}.tmp`))
    await expect(writeWhole(folder, third, 'x\n', ALWAYS)).rejects.toThrow(/is not a plain file/)
  })

  it('never write a state file larger than the reader’s cap', async () => {
    await expect(writeWhole(folder, 'state_1_X.json', 'x'.repeat(READ_CAP_BYTES + 1), ALWAYS)).rejects.toThrow(/would be larger/)
    expect(fs.existsSync(path.join(folder, 'state_1_X.json'))).toBe(false)
    expect(await writeWhole(folder, 'state_1_X.json', 'x'.repeat(READ_CAP_BYTES), ALWAYS)).toBe('written')
  })

  it('are read under the cap counted on the OPENED handle’s bytes — whatever a stat says of the size', async () => {
    const name = 'state_1_X.json'
    fs.writeFileSync(path.join(folder, name), 'y'.repeat(READ_CAP_BYTES + 10))
    // Both stats lie that the file is small: only what the handle gives can refuse it.
    const lstat = fs.lstatSync.bind(fs)
    vi.spyOn(fs, 'lstatSync').mockImplementation((file: fs.PathLike) => Object.assign(lstat(file), { size: 10 }))
    const open = fs.promises.open.bind(fs.promises)
    vi.spyOn(fs.promises, 'open').mockImplementation(async (...args: Parameters<typeof fs.promises.open>) => {
      const handle = await open(...args)
      const stat = handle.stat.bind(handle)
      Object.assign(handle, { stat: async () => Object.assign(await stat(), { size: 10 }) })
      return handle
    })
    await expect(readCapped(folder, name)).rejects.toThrow(/is larger than/)
    vi.restoreAllMocks()
    fs.writeFileSync(path.join(folder, name), 'z'.repeat(READ_CAP_BYTES))
    expect((await readCapped(folder, name))?.length).toBe(READ_CAP_BYTES)
    expect(await readCapped(folder, 'state_2_X.json')).toBeNull()
  })
})

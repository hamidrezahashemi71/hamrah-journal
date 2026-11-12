import { execFileSync, spawn, type ChildProcess } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import Database from 'better-sqlite3'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import type { TerminalReading, TerminalSnapshot } from '../../shared/schemas/terminal.ts'
import { localDay } from '../../shared/time.ts'
import { takeBackup } from '../backup/export.ts'
import { openDb } from '../db/connection.ts'
import { liveConfigText } from '../db/live-config.ts'
import { migrate } from '../db/migrate.ts'
import { dataPathsOf } from '../db/paths.ts'
import { RELEASE_TEST_PORTS } from '../dev/test-ports.ts'
import { writeMediaFile } from '../media/storage.ts'
import { createAccount } from '../repository/accounts.ts'
import { createCardImage } from '../repository/card-images.ts'
import { createCard } from '../repository/cards.ts'
import { makeAccount, makeCard, makeImage } from '../test-support/fixtures.ts'
import { SPAWNED_SERVER_TEST_MS } from '../test-support/spawned-server.ts'
import { SNAPSHOT } from '../test-support/terminal-snapshot.ts'
import { patientHealth } from './facts.ts'
import { realFiles, type MoveFiles } from './move-data-files.ts'
import { gatherMoveFacts } from './move-data-facts.ts'
import type { MoveLayout } from './move-data-plan.ts'
import { moveData, type MoveEffects, type MoveWaits } from './move-data.ts'

/**
 * **The whole move, rehearsed on a scratch journal beside his running one** (item 00, D-973).
 *
 * A scratch root holds a development tree (a `git init` with THIS repository's `.gitignore`, so `/data.moved-*` is
 * proved to be there), its `data/` (a journal with a card, a screenshot and a backup), and a live checkout made of this
 * working copy's `server/` and `shared/` — copied, never a junction: through a junction Node would run this tree's code,
 * whose `data/` is his — with its own `live.json`. The move runs for real: its facts, git, the checkpoint, the rename, the
 * copy, the sha256 comparison, `live.json`, a real `node server/main.ts` started and stopped on a test-only port, its
 * health. Only MetaTrader's reading and the connector's health are stand-ins.
 *
 * **Nothing here can reach his journal**: the scratch journal is started with `HAMRAH_DATA_ROOT` = the folder ITS
 * `live.json` names at that moment (the live checkout refuses any other — `liveRootOverridden` — so health still proves
 * the server follows the file), a dead connector address, the live guard off, and a temp `APPDATA` / exec / prep / SIM
 * root. Neither 8787 nor 18813 is touched.
 */
const REPO = path.resolve(fileURLToPath(new URL('../..', import.meta.url)))
const MODULES = path.join(REPO, 'node_modules')
const LONG = 8 * SPAWNED_SERVER_TEST_MS
const AT = new Date('2026-11-13T09:00:00Z')
let root: string, dev: string, live: string, data: string, target: string, port: number, imagePath: string, backupName: string
let journal: ChildProcess | null = null
let tick = 0
let interrupt: (() => boolean) = () => false
const log: string[] = []
const flat: TerminalSnapshot = { ...SNAPSHOT, orders: [], positions: [] }
let reading: TerminalReading = { state: 'present', snapshot: flat }

const read = (file: string): string => fs.readFileSync(file, 'utf8')
const sha = (file: string): string => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')
const liveJson = (): string => path.join(live, 'live.json')
const moved = (): string => path.join(dev, `data.moved-${localDay(AT)}`)

function isolated(extra: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {
    ...process.env, APPDATA: path.join(root, 'appdata'), HAMRAH_EXEC_FOLDER: path.join(root, 'exec'), HAMRAH_PREP_FOLDER: path.join(root, 'prep'),
    HAMRAH_SIM_ROOT: path.join(root, 'hamrah-sim'), HAMRAH_CONNECTOR_URL: 'http://127.0.0.1:9', HAMRAH_LIVE_GUARD: 'off',
  }
  for (const name of ['HAMRAH_DATA_ROOT', 'HAMRAH_EXPORT_ROOT', 'HAMRAH_INSTANCE', 'HAMRAH_RECORDER_FOLDER', 'PORT']) delete env[name]
  return { ...env, ...extra }
}

/** The scratch journal, from the scratch live checkout, on the folder its `live.json` names now; resolves at its banner. */
function startJournal(): Promise<void> {
  const named = (JSON.parse(read(liveJson())) as { data_root: string }).data_root
  const child = spawn(process.execPath, [path.join(live, 'server', 'main.ts')], { cwd: live, env: isolated({ HAMRAH_DATA_ROOT: named, PORT: String(port) }), stdio: ['ignore', 'pipe', 'pipe'] })
  journal = child
  let output = ''
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { child.kill(); reject(new Error(`no banner within 30 s:\n${output}`)) }, 30_000)
    const collect = (chunk: Buffer): void => {
      output += chunk.toString()
      if (/ {2}app {2}http/.test(output)) { clearTimeout(timer); resolve() }
    }
    child.stdout.on('data', collect)
    child.stderr.on('data', collect)
    child.on('exit', (code) => { clearTimeout(timer); if (process.env.HAMRAH_MOVE_TRACE === '1') console.log(`journal exited ${String(code)}:\n${output}`); if (code !== 0) reject(new Error(`exited ${String(code)}:\n${output}`)) })
  })
}

async function stopJournal(): Promise<void> {
  const child = journal
  journal = null
  if (child === null || child.exitCode !== null || child.signalCode !== null) return
  const exited = new Promise<void>((resolve) => { child.once('exit', () => { resolve() }) })
  child.kill()
  await exited
}

const effects = (over: Partial<MoveEffects> = {}): MoveEffects => ({
  stop: () => stopJournal(),
  start: () => startJournal(),
  connectorOk: () => Promise.resolve(true),
  interrupted: () => interrupt(),
  now: () => new Date(AT.getTime() + 1000 * (tick += 1)),
  ...over,
})
const layout = (): MoveLayout => ({ devRoot: dev, liveRoot: live, target, journalPort: port, stopPorts: [port] })
const WAITS = { portsFreeMs: 10_000, journalMs: 30_000, connectorMs: 2_000 }
const moveOnce = async (over: Partial<MoveEffects> = {}, files: MoveFiles = realFiles(1_000), check = false, waits: MoveWaits = WAITS): Promise<number> => {
  log.length = 0
  const gather = () => gatherMoveFacts(layout(), { terminal: () => Promise.resolve(reading), now: AT })
  return moveData({ check }, layout(), gather, effects(over), files, (line) => { log.push(line) }, waits)
}
const said = (): string => log.join('\n')
const healthNow = (): ReturnType<typeof patientHealth> => patientHealth(port, 15)

/** Nothing changed: `live.json` as it was, `data/` where it was, no copy in the target's place, his journal answers from `data/`. */
async function expectAsBefore(original: string): Promise<void> {
  expect(read(liveJson())).toBe(original)
  expect(fs.existsSync(path.join(data, 'hamrah.db'))).toBe(true)
  expect(fs.existsSync(moved())).toBe(false)
  expect(fs.existsSync(target)).toBe(false)
  expect(fs.existsSync(`${target}.copying`)).toBe(false)
  expect(await healthNow()).toMatchObject({ code_root: live, data_root: data })
}

beforeAll(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-move-'))
  dev = path.join(root, 'hamrah-journal')
  live = path.join(root, 'hamrah-live')
  data = path.join(dev, 'data')
  target = path.join(root, 'hamrah-data')
  port = RELEASE_TEST_PORTS.move
  await new Promise<void>((resolve, reject) => { // free at the start, or the run says so rather than talking to whatever holds it
    const probe = net.createServer().once('error', () => { reject(new Error(`port ${String(port)} is held — a scratch move left running?`)) })
    probe.listen(port, '127.0.0.1', () => { probe.close(() => { resolve() }) })
  })
  fs.mkdirSync(dev, { recursive: true })
  fs.copyFileSync(path.join(REPO, '.gitignore'), path.join(dev, '.gitignore'))
  execFileSync('git', ['init', '--quiet'], { cwd: dev, stdio: 'ignore' })
  const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard', '--', 'server', 'shared', 'client', 'package.json'], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
    .split('\n').map((line) => line.trim()).filter((file) => file !== '' && !file.endsWith('.test.ts') && !file.endsWith('.test.tsx'))
  for (const file of files) {
    fs.mkdirSync(path.dirname(path.join(live, file)), { recursive: true })
    fs.copyFileSync(path.join(REPO, file), path.join(live, file))
  }
  fs.symlinkSync(MODULES, path.join(live, 'node_modules'), 'junction')

  // His journal as it is today: inside the development tree, with a screenshot and a backup.
  const { dbFile, mediaRoot, backupsRoot } = dataPathsOf(data)
  fs.mkdirSync(mediaRoot, { recursive: true })
  const db = openDb(dbFile)
  try {
    migrate(db)
    const account = createAccount(db, makeAccount())
    const card = createCard(db, makeCard(account.id), { by: 'owner' })
    const image = createCardImage(db, makeImage(card.id), { by: 'owner' })
    imagePath = image.file_path
    writeMediaFile(mediaRoot, image.file_path, new Uint8Array([0x89, 0x50, 0x4e, 0x47]))
    writeMediaFile(mediaRoot, image.thumb_path ?? '', new Uint8Array([0x52, 0x49, 0x46, 0x46]))
    backupName = path.basename(takeBackup(db, backupsRoot, mediaRoot, AT).backup.directory)
  } finally {
    db.close()
  }
  fs.writeFileSync(liveJson(), liveConfigText(data))
  await startJournal()
  expect(await healthNow(), 'the scratch journal answers before the first move').toMatchObject({ code_root: live, data_root: data })
}, LONG)

afterAll(async () => {
  await stopJournal()
  const link = path.join(live, 'node_modules')
  if (fs.existsSync(link)) fs.unlinkSync(link)
  if (fs.existsSync(link)) throw new Error(`${link} is still there; not removing ${root}`)
  expect(fs.existsSync(path.join(MODULES, 'hono', 'package.json'))).toBe(true)
  fs.rmSync(root, { recursive: true, force: true })
}, LONG)

describe('the scratch move, refused — nothing stopped or changed', () => {
  it('-Check: prints the plan and touches nothing', async () => {
    const original = read(liveJson())
    expect(await moveOnce({}, realFiles(1_000), true), said()).toBe(0)
    expect(said()).toContain(`old folder renamed ${moved()}`)
    await expectAsBefore(original)
  }, LONG)

  it('an open position, and a MetaTrader it cannot read', async () => {
    const original = read(liveJson())
    reading = { state: 'present', snapshot: { ...flat, positions: SNAPSHOT.positions } }
    expect(SNAPSHOT.positions.length).toBeGreaterThan(0)
    expect(await moveOnce(), said()).toBe(1)
    expect(said()).toMatch(/open position\(s\).*Move when flat\./s)
    expect(said()).not.toContain('AllowOpenPositions')
    reading = { state: 'absent', reason: 'connector' }
    expect(await moveOnce(), said()).toBe(1)
    expect(said()).toContain('the connector does not answer')
    expect(said()).toContain('Nothing was stopped or changed.')
    reading = { state: 'present', snapshot: flat }
    await expectAsBefore(original)
  }, LONG)

  it('Ctrl+C while the checks were read: nothing stopped for it (review m1)', async () => {
    const original = read(liveJson())
    const before = await healthNow()
    interrupt = () => true
    try {
      expect(await moveOnce(), said()).toBe(1)
    } finally {
      interrupt = () => false
    }
    expect(said()).toContain('interrupted before anything was stopped')
    expect(await healthNow(), 'the same process: never stopped').toEqual(before)
    await expectAsBefore(original)
  }, LONG)

  it('a window closed mid-copy on an earlier day: the old folder found under that day\'s name, and the one rename back said (review m3)', async () => {
    const original = read(liveJson())
    await stopJournal()
    const yesterday = path.join(dev, 'data.moved-2026-11-10')
    fs.renameSync(data, yesterday)
    expect(await moveOnce(), said()).toBe(1)
    expect(said()).toContain(`rename ${yesterday} back to ${data} first`)
    fs.renameSync(yesterday, data)
    await startJournal()
    await expectAsBefore(original)
  }, LONG)

  it('a copy left from an earlier run', async () => {
    const original = read(liveJson())
    fs.mkdirSync(`${target}.copying`)
    expect(await moveOnce(), said()).toBe(1)
    expect(said()).toContain('a move never writes into a folder that is already there')
    fs.renameSync(`${target}.copying`, `${target}.failed-earlier`)
    await expectAsBefore(original)
  }, LONG)
})

describe('the scratch move, failing before the start — everything put back, both started on the old folder', () => {
  it('integrity_check not ok: nothing renamed, nothing copied', async () => {
    const original = read(liveJson())
    const files = { ...realFiles(1_000), checkpoint: () => ({ busy: 0, integrity: '*** in database main *** Page 7: btreeInitPage() returns error code 11' }) }
    expect(await moveOnce({}, files), said()).toBe(1)
    expect(said()).toContain('integrity_check answered')
    await expectAsBefore(original)
  }, LONG)

  it('a rename Windows refuses — another program has a file in data/ open (Vite, Explorer, a scanner)', async () => {
    const original = read(liveJson())
    let holder: Database.Database | null = null
    const files: MoveFiles = { ...realFiles(1_000), checkpoint: (db) => { const done = realFiles().checkpoint(db); holder = new Database(db, { readonly: true }); return done } }
    try {
      expect(await moveOnce({}, files), said()).toBe(1)
    } finally {
      (holder as Database.Database | null)?.close()
    }
    expect(said()).toContain('STOPPED BEFORE THE START')
    await expectAsBefore(original)
  }, LONG)

  it('a copy that is not the source, byte for byte', async () => {
    const original = read(liveJson())
    const real = realFiles(1_000)
    const files: MoveFiles = { ...real, copy: (from, to) => { real.copy(from, to); fs.appendFileSync(path.join(to, 'media', imagePath), 'x') } }
    expect(await moveOnce({}, files), said()).toBe(1)
    expect(said()).toMatch(/the copy differs: media\/.* bytes, the copy/)
    expect(fs.readdirSync(root).filter((name) => /^hamrah-data\.failed-\d{8}T\d{6}Z$/.test(name)), 'the copy kept, never deleted').toHaveLength(1)
    await expectAsBefore(original)
  }, LONG)

  it('Ctrl+C after live.json was written: live.json, the folder name and the copy all put back', async () => {
    const original = read(liveJson())
    interrupt = () => read(liveJson()) !== original // true from the moment the move wrote live.json
    try {
      expect(await moveOnce(), said()).toBe(1)
    } finally {
      interrupt = () => false
    }
    expect(said()).toContain('interrupted (Ctrl+C or the window closed)')
    expect(said()).toContain('live.json names the old folder again')
    await expectAsBefore(original)
  }, LONG)

  it('a placed copy a scanner will not let go of: the old folder still gets its name back, and the stop is said (review m2)', async () => {
    const original = read(liveJson())
    const real = realFiles(1_000)
    interrupt = () => read(liveJson()) !== original
    const files: MoveFiles = { ...real, rename: (from, to) => (from === target ? Promise.reject(Object.assign(new Error('EBUSY: held by a scanner'), { code: 'EBUSY' })) : real.rename(from, to)) }
    try {
      expect(await moveOnce({}, files), said()).toBe(1)
    } finally {
      interrupt = () => false
    }
    expect(said()).toContain(`NOT put back: the copy kept as ${target}.failed-`)
    expect(said()).toContain(`put back   ${data} has its name again`)
    expect(said()).toContain('HIS JOURNAL IS STOPPED')
    expect(read(liveJson())).toBe(original)
    expect(fs.existsSync(path.join(data, 'hamrah.db'))).toBe(true)
    // The printed step 3, by hand — then he starts it.
    fs.renameSync(target, `${target}.failed-scanner`)
    await startJournal()
    await expectAsBefore(original)
  }, LONG)
})

describe('the scratch move, end to end', () => {
  it('a journal that does not answer after the start: nothing put back, the state and the way back said — and that way back works', async () => {
    const original = read(liveJson())
    expect(await moveOnce({ start: () => Promise.resolve() }, realFiles(1_000), false, { ...WAITS, journalMs: 2_000 }), said()).toBe(1)
    expect(said()).toContain(`HIS JOURNAL DID NOT ANSWER from ${target}`)
    expect(JSON.parse(read(liveJson()))).toEqual({ v: 1, data_root: target })
    expect(fs.existsSync(moved())).toBe(true)
    // The printed way back, by hand, in its order: the copy aside, the old folder its name, then live.json.
    expect(said()).toMatch(/2\. rename .*hamrah-data to hamrah-data\.failed-<anything>[\s\S]*3\. if [\s\S]*4\. copy .*live\.json\.before-move over/)
    fs.renameSync(target, `${target}.failed-wayback`)
    fs.renameSync(moved(), data)
    fs.copyFileSync(`${liveJson()}.before-move`, liveJson())
    await startJournal()
    await expectAsBefore(original)
  }, LONG)

  it('moves his journal: the copy identical, live.json names it, health answers from it, the image and the backup open', async () => {
    let movedSha = ''
    const real = realFiles(1_000)
    const files: MoveFiles = { ...real, copy: (from, to) => { real.copy(from, to); movedSha = sha(path.join(from, 'hamrah.db')) } }
    expect(await moveOnce({}, files), said()).toBe(0)
    expect(said()).toMatch(/copied {6}\d+ files, \d+ bytes · sizes and sha256: identical/)
    expect(said()).toContain('integrity_check: ok')
    expect(said()).toContain(`move — done: his journal is ${target}`)
    expect(JSON.parse(read(liveJson()))).toEqual({ v: 1, data_root: target })
    expect(JSON.parse(read(`${liveJson()}.before-move`))).toEqual({ v: 1, data_root: data })
    expect(fs.existsSync(data)).toBe(false)
    expect(fs.existsSync(path.join(moved(), 'hamrah.db'))).toBe(true)
    expect(fs.existsSync(`${target}.copying`)).toBe(false)
    expect(await healthNow()).toMatchObject({ code_root: live, data_root: target })
    // The bytes were compared before the start (the line above); since then the journal has written to its new folder.
    expect(fs.existsSync(path.join(moved(), 'hamrah.db-wal')) && fs.statSync(path.join(moved(), 'hamrah.db-wal')).size > 0, 'checkpointed before the copy').toBe(false)
    expect(sha(path.join(moved(), 'hamrah.db')), 'the old folder is never opened after the rename').toBe(movedSha)
    const image = await fetch(`http://127.0.0.1:${String(port)}/media/${imagePath}`)
    expect(image.status).toBe(200)
    expect(new Uint8Array(await image.arrayBuffer())).toEqual(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))
    const backups = await fetch(`http://127.0.0.1:${String(port)}/api/backups/list`)
    expect(backups.status).toBe(200)
    expect(JSON.stringify(await backups.json())).toContain(backupName)
  }, LONG)

  it('run again: already done, nothing stopped', async () => {
    const health = await healthNow()
    expect(await moveOnce(), said()).toBe(0)
    expect(said()).toContain('move — already done')
    expect(said()).not.toContain('Nothing listens')
    expect(await healthNow()).toEqual(health)
  }, LONG)

  it('already done, with both stopped (a move killed after live.json): says to start them (review m4)', async () => {
    await stopJournal()
    expect(await moveOnce(), said()).toBe(0)
    expect(said()).toContain(`Nothing listens on ${String(port)}: start both`)
    await startJournal()
  }, LONG)
})

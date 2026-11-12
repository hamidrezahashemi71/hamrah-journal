import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { JOURNAL_SERVER_PORT, PortTaken } from '../http/listen.ts'
import { DEFAULT_SIM_CONFIG, SIM_JOURNAL_PORT, simLayout } from '../sim/launch-config.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { openDb } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'
import { main, migrationTargetOf } from './migrate-cli.ts'
import { dataPathsOf } from './paths.ts'

/**
 * **`pnpm db:migrate` checks the port of the journal it migrates** (UX-7 item 7, D-840). The owner's case of 2026-10-31:
 * his journal up on 8787, the simulator's journal pointed at by `HAMRAH_DATA_ROOT` — refused for the wrong server.
 *
 * No port is bound here: `portFree` is handed a fake that says which ports are held, so his real 8787 (which may be
 * up while this runs) is never probed, and the journals are temp folders laid out as a SIM root.
 */
let scratch: string
let errors: string[]
let logs: string[]

const heldOnly = (...held: number[]) => (port: number): Promise<void> =>
  held.includes(port) ? Promise.reject(new PortTaken(port)) : Promise.resolve()

/** A journal one migration behind its code, as a pull leaves it (`main-startup.integration.test.ts`'s shape). */
function journalOneBehind(root: string): string {
  const all = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql')).sort()
  const withheld = all.at(-1)
  if (withheld === undefined) throw new Error('there are no migrations, so this test cannot be written')
  const subset = path.join(scratch, 'migrations-so-far')
  fs.mkdirSync(subset, { recursive: true })
  for (const file of all.slice(0, -1)) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(subset, file))
  fs.mkdirSync(root, { recursive: true })
  const db = openDb(dataPathsOf(root).dbFile)
  try {
    migrateDeliberately(db, subset)
  } finally {
    db.close()
  }
  return withheld
}

beforeEach(() => {
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-migrate-cli-'))
  errors = []
  logs = []
  vi.spyOn(console, 'error').mockImplementation((line: unknown) => { errors.push(String(line)) })
  vi.spyOn(console, 'log').mockImplementation((line: unknown) => { logs.push(String(line)) })
})

afterEach(() => {
  vi.restoreAllMocks()
  process.exitCode = undefined
  fs.rmSync(scratch, { recursive: true, force: true })
})

describe('which port a migration checks', () => {
  it('the simulator journal: its own port, 8790 without a sim.json', () => {
    const root = path.join(scratch, 'hamrah-sim')
    expect(migrationTargetOf({ HAMRAH_SIM_ROOT: root }, simLayout(root).journal)).toEqual({ instance: 'SIM', port: SIM_JOURNAL_PORT })
  })

  it("the simulator journal: sim.json's port when the file names one — read, never written", () => {
    const root = path.join(scratch, 'hamrah-sim')
    const layout = simLayout(root)
    fs.mkdirSync(root, { recursive: true })
    fs.writeFileSync(layout.config, JSON.stringify({ ...DEFAULT_SIM_CONFIG, ports: { journal: 8795, replay: 18825 } }))
    const before = fs.readFileSync(layout.config, 'utf8')
    expect(migrationTargetOf({ HAMRAH_SIM_ROOT: root }, layout.journal)).toEqual({ instance: 'SIM', port: 8795 })
    expect(fs.readFileSync(layout.config, 'utf8')).toBe(before)
  })

  it('any other journal: his port, as before', () => {
    const root = path.join(scratch, 'hamrah-sim')
    expect(migrationTargetOf({ HAMRAH_SIM_ROOT: root }, path.join(scratch, 'data'))).toEqual({ instance: 'WORK', port: JOURNAL_SERVER_PORT })
  })
})

describe('db:migrate on the simulator journal', () => {
  it('proceeds while HIS journal holds 8787 — that server never opens this database', async () => {
    const root = path.join(scratch, 'hamrah-sim')
    const journal = simLayout(root).journal
    const withheld = journalOneBehind(journal)
    await main({ env: { HAMRAH_SIM_ROOT: root }, dataRoot: journal, portFree: heldOnly(JOURNAL_SERVER_PORT) })

    expect(process.exitCode).toBeUndefined()
    expect(errors).toEqual([])
    expect(logs).toContain(`db:migrate — applied 1: ${withheld}`)
    expect(logs.some((line) => line.startsWith('db:migrate — image before anything was applied: '))).toBe(true)
  })

  it('refuses while the simulator holds its port, names that port, and never says to stop his journal', async () => {
    const root = path.join(scratch, 'hamrah-sim')
    const journal = simLayout(root).journal
    await main({ env: { HAMRAH_SIM_ROOT: root }, dataRoot: journal, portFree: heldOnly(SIM_JOURNAL_PORT) })

    expect(process.exitCode).toBe(1)
    expect(errors.join('\n')).toContain(`listening on ${String(SIM_JOURNAL_PORT)}`)
    expect(errors.join('\n')).not.toContain('install-startup.ps1 -Stop')
    expect(fs.existsSync(dataPathsOf(journal).dbFile)).toBe(false)
  })
})

describe('db:migrate on any other journal', () => {
  /** Rule 19 since DEPLOY-1 (D-971): his journal is upgraded by a release, which stops and starts it — never by hand. */
  it('refuses while 8787 is held, naming the release and never the stop', async () => {
    const journal = path.join(scratch, 'data')
    await main({ env: { HAMRAH_SIM_ROOT: path.join(scratch, 'hamrah-sim') }, dataRoot: journal, portFree: heldOnly(JOURNAL_SERVER_PORT) })

    expect(process.exitCode).toBe(1)
    expect(errors.join('\n')).toContain(`listening on ${String(JOURNAL_SERVER_PORT)}`)
    expect(errors.join('\n')).toContain('powershell -ExecutionPolicy Bypass -File scripts\\release.ps1 <commit>')
    expect(errors.join('\n')).not.toContain('install-startup.ps1 -Stop')
    expect(fs.existsSync(dataPathsOf(journal).dbFile)).toBe(false)
  })
})

/**
 * **`--journal sim` — the simulator's journal, named as a word, checked on ITS port** (DEPLOY-1, D-970). What
 * `scripts\release.ps1` runs in the live checkout after his own journal, so the SIM journal follows the live code too.
 */
describe('db:migrate --journal sim', () => {
  const simRoot = (): string => path.join(scratch, 'hamrah-sim')
  const his = (): string => path.join(scratch, 'data')

  it('migrates the SIM root\'s journal while HIS journal holds 8787 — and never touches his', async () => {
    const journal = simLayout(simRoot()).journal
    const withheld = journalOneBehind(journal)
    await main({ env: { HAMRAH_SIM_ROOT: simRoot() }, dataRoot: his(), portFree: heldOnly(JOURNAL_SERVER_PORT), argv: ['--journal', 'sim'] })

    expect(errors).toEqual([])
    expect(process.exitCode).toBeUndefined()
    expect(logs).toContain(`db:migrate — journal ${journal}`)
    expect(logs).toContain(`db:migrate — applied 1: ${withheld}`)
    expect(fs.existsSync(dataPathsOf(his()).dbFile)).toBe(false)
  })

  it('refuses while the simulator holds its port, naming that port — sim.json\'s when it names one', async () => {
    const layout = simLayout(simRoot())
    journalOneBehind(layout.journal)
    fs.writeFileSync(layout.config, JSON.stringify({ ...DEFAULT_SIM_CONFIG, ports: { journal: 8795, replay: 18825 } }))
    const before = fs.statSync(dataPathsOf(layout.journal).dbFile).mtimeMs
    await main({ env: { HAMRAH_SIM_ROOT: simRoot() }, dataRoot: his(), portFree: heldOnly(8795), argv: ['--journal', 'sim'] })

    expect(process.exitCode).toBe(1)
    expect(errors.join('\n')).toContain('listening on 8795')
    expect(errors.join('\n')).not.toContain(`listening on ${String(JOURNAL_SERVER_PORT)}`)
    expect(fs.statSync(dataPathsOf(layout.journal).dbFile).mtimeMs).toBe(before)
  })

  it('refuses where there is no simulator journal, and creates none', async () => {
    await main({ env: { HAMRAH_SIM_ROOT: simRoot() }, dataRoot: his(), portFree: heldOnly(), argv: ['--journal', 'sim'] })

    expect(process.exitCode).toBe(1)
    expect(errors.join('\n')).toContain('there is no simulator journal at')
    expect(fs.existsSync(dataPathsOf(simLayout(simRoot()).journal).dbFile)).toBe(false)
  })

  it('refuses beside HAMRAH_DATA_ROOT, which would name a second journal', async () => {
    journalOneBehind(simLayout(simRoot()).journal)
    await main({ env: { HAMRAH_SIM_ROOT: simRoot(), HAMRAH_DATA_ROOT: his() }, dataRoot: his(), portFree: heldOnly(), argv: ['--journal', 'sim'] })

    expect(process.exitCode).toBe(1)
    expect(errors.join('\n')).toContain('HAMRAH_DATA_ROOT names another')
  })

  it.each([[['--journal', 'live']], [['--force']]])('refuses a command line it does not know: %j', async (argv) => {
    await main({ env: { HAMRAH_SIM_ROOT: simRoot() }, dataRoot: his(), portFree: heldOnly(), argv })

    expect(process.exitCode).toBe(1)
    expect(fs.existsSync(dataPathsOf(his()).dbFile)).toBe(false)
  })
})

/**
 * **A development tree never migrates the journal the live checkout serves** (DEPLOY-1, D-969; data-integrity-reviewer
 * S1): the remedy a pending refusal prints, typed in hamrah-journal after the cut-over, would otherwise put an
 * unreleased migration on his journal. Laid out in a temp root: a dev tree, its sibling hamrah-live, a journal in data/.
 */
describe('db:migrate from a development tree, after the cut-over', () => {
  const layout = (): { dev: string; live: string; journal: string } => {
    const dev = path.join(scratch, 'hamrah-journal')
    const live = path.join(scratch, 'hamrah-live')
    const journal = path.join(dev, 'data')
    fs.mkdirSync(live, { recursive: true })
    fs.writeFileSync(path.join(live, 'live.json'), JSON.stringify({ v: 1, data_root: journal }))
    return { dev, live, journal }
  }

  it('refuses the journal hamrah-live serves, names where it is served from, and writes nothing', async () => {
    const { dev, live, journal } = layout()
    const withheld = journalOneBehind(journal)
    await main({ env: { HAMRAH_SIM_ROOT: path.join(scratch, 'hamrah-sim') }, dataRoot: journal, portFree: heldOnly(), checkoutRoot: dev })

    expect(process.exitCode).toBe(1)
    expect(errors.join('\n')).toContain('Refusing to open this journal from a development tree')
    expect(errors.join('\n')).toContain(`served   from ${live}`)
    expect(logs.some((line) => line.includes(withheld))).toBe(false)
  })

  it('the live checkout itself migrates it', async () => {
    const { live, journal } = layout()
    const withheld = journalOneBehind(journal)
    await main({ env: { HAMRAH_SIM_ROOT: path.join(scratch, 'hamrah-sim') }, dataRoot: journal, portFree: heldOnly(), checkoutRoot: live })

    expect(errors).toEqual([])
    expect(logs).toContain(`db:migrate — applied 1: ${withheld}`)
  })
})

/** A journal ahead of this code is refused on the deliberate path too (D-970) — said, exit 1, nothing applied. */
describe('db:migrate on a journal ahead of this code', () => {
  it('refuses, says which version, and applies nothing', async () => {
    const journal = path.join(scratch, 'data')
    fs.mkdirSync(journal, { recursive: true })
    const db = openDb(dataPathsOf(journal).dbFile)
    try {
      migrateDeliberately(db)
      db.prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)').run('9999_newer.sql', '2026-11-12T09:00:00.000Z')
    } finally {
      db.close()
    }
    await main({ env: { HAMRAH_SIM_ROOT: path.join(scratch, 'hamrah-sim') }, dataRoot: journal, portFree: heldOnly() })

    expect(process.exitCode).toBe(1)
    expect(errors.join('\n')).toContain('ahead of this code')
    expect(errors.join('\n')).toContain('9999_newer.sql')
    expect(logs.some((line) => line.startsWith('db:migrate — image before'))).toBe(false)
  })
})

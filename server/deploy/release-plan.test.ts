import path from 'node:path'

import { describe, expect, it } from 'vitest'

import type { TerminalReading } from '../../shared/schemas/terminal.ts'
import type { VerifyRecord } from '../dev/verify-history.ts'
import { SNAPSHOT } from '../test-support/terminal-snapshot.ts'
import { decideRelease, needsBuild, needsInstall, touchesClient, type ReleaseFacts } from './release-plan.ts'

/**
 * **Every refusal of `scripts\release.ps1`, one case each** (DEPLOY-1, D-971) — the decision is pure, so each branch is
 * named and checked here, and a refusal is proved to leave a plan nowhere in sight. The scratch release
 * (`release.integration.test.ts`) proves the same refusals stop nothing on disk.
 */
const DEV = path.resolve('/x/hamrah-journal')
const LIVE = path.resolve('/x/hamrah-live')
const DATA = path.join(DEV, 'data')
const PATHS = { devRoot: DEV, liveRoot: LIVE, dataRoot: DATA, journalPort: 8787 }
const SHA = 'b'.repeat(40)
const TREE = 't'.repeat(40)
const FROM = 'a'.repeat(40)
const MIGRATIONS = ['0001_init.sql', '0066_note1a.sql', '0067_next.sql']

const record = (tree: string, ready: boolean): VerifyRecord => ({ at: '2026-11-12T18:00:00+03:30', tree, resume: false, ready, total_s: 2000, start_time: null, stages: [] })
const FLAT: TerminalReading = { state: 'present', snapshot: { ...SNAPSHOT, orders: [], positions: [] } }

/** A release that goes: gated, flat, the live checkout at the commit before, his journal running from it. */
const facts = (over: Partial<ReleaseFacts> = {}): ReleaseFacts => ({
  commitish: 'b',
  target: { sha: SHA, tree: TREE },
  records: [record(TREE, true)],
  applied: ['0001_init.sql', '0066_note1a.sql'],
  targetMigrations: MIGRATIONS,
  targetReadsLiveJson: true,
  simApplied: null,
  terminal: FLAT,
  allowOpen: false,
  holder: { held: true, health: { code_root: LIVE, data_root: DATA, commit: FROM } },
  live: { state: 'present', worktreeOfDev: true, dirty: [], head: FROM, liveConfigRoot: DATA },
  changedSinceHead: ['server/db/migrations/0067_next.sql'],
  installed: true,
  released: true,
  changedSinceBuild: ['server/db/migrations/0067_next.sql'],
  ...over,
})

const refusals = (over: Partial<ReleaseFacts>): string => {
  const decision = decideRelease(facts(over), PATHS)
  if (decision.ok) throw new Error('expected a refusal, got a plan')
  return decision.refusals.join('\n')
}

describe('a release that goes', () => {
  it('plans the migration, and neither an install nor a build when only a migration changed', () => {
    expect(decideRelease(facts(), PATHS)).toEqual({
      ok: true,
      plan: { sha: SHA, gatedAt: '2026-11-12T18:00:00+03:30', first: false, create: false, repoint: false, from: FROM, pending: ['0067_next.sql'], simPending: null, install: false, build: false, notes: [] },
    })
  })

  it('is a first release — set up while his journal runs — when there is no hamrah-live, and stops his dev-tree journal', () => {
    const decision = decideRelease(facts({ live: { state: 'absent' }, holder: { held: true, health: { data_root: DATA, commit: FROM } }, changedSinceHead: null, changedSinceBuild: null, installed: false }), PATHS)
    expect(decision.ok && decision.plan).toMatchObject({ first: true, create: true, from: null, install: true, build: true })
  })

  it('resumes a first release whose setup stopped before live.json', () => {
    const decision = decideRelease(facts({ live: { state: 'present', worktreeOfDev: true, dirty: [], head: FROM, liveConfigRoot: null }, holder: { held: false } }), PATHS)
    expect(decision.ok && decision.plan).toMatchObject({ first: true, create: false, repoint: true })
  })

  it('re-points the shortcuts until a release has come up healthy from hamrah-live — a re-run after a failed first one', () => {
    const decision = decideRelease(facts({ released: false }), PATHS)
    expect(decision.ok && decision.plan).toMatchObject({ first: false, repoint: true })
  })

  it('plans the simulator journal\'s own pending migrations', () => {
    const decision = decideRelease(facts({ simApplied: ['0001_init.sql'] }), PATHS)
    expect(decision.ok && decision.plan.simPending).toEqual(['0066_note1a.sql', '0067_next.sql'])
  })
})

describe('the gate', () => {
  it('refuses a commit whose own tree has no green run — and names the runs it has', () => {
    const text = refusals({ records: [record('c'.repeat(40), true)] })
    expect(text).toContain('its full gate is not recorded green')
    expect(text).toContain('tree cccccccc  green')
  })

  it('refuses a tree whose only run was red, and says so', () => {
    expect(refusals({ records: [record(TREE, false)] })).toContain('(it ran, and was red)')
  })

  it('refuses an unknown commit before anything else', () => {
    expect(refusals({ target: null })).toBe(`b is not a commit in ${DEV}.`)
  })

  /** Its code would not read live.json: from hamrah-live it would CREATE an empty journal in hamrah-live\data (S2). */
  it('refuses a commit older than DEPLOY-1, and one with no migrations at all', () => {
    expect(refusals({ targetReadsLiveJson: false })).toContain('is older than DEPLOY-1')
    expect(refusals({ targetMigrations: [] })).toContain('holds no server/db/migrations')
  })
})

describe('MetaTrader', () => {
  it('refuses an open position or a pending order, naming each', () => {
    const text = refusals({ terminal: { state: 'present', snapshot: SNAPSHOT } })
    expect(text).toContain('1 open position(s) and 1 pending order(s)')
    expect(text).toContain('POSITION:375371968 EURUSD SHORT 0.04 lot')
    expect(text).toContain('ORDER:375371967 XAUUSD BUY_LIMIT 0.20 lot')
    expect(text).toContain('-AllowOpenPositions')
  })

  it.each([
    [{ state: 'absent', reason: 'connector' } as const, 'the connector does not answer'],
    [{ state: 'absent', reason: 'terminal' } as const, 'MetaTrader is not open or not logged in'],
    [{ state: 'unreadable', detail: 'orders: wrong' } as const, 'could not be read (orders: wrong)'],
  ])('refuses when it cannot tell: %j', (terminal, why) => {
    expect(refusals({ terminal })).toContain(why)
  })

  it('goes ahead with -AllowOpenPositions, and keeps what it saw as a note', () => {
    const decision = decideRelease(facts({ terminal: { state: 'present', snapshot: SNAPSHOT }, allowOpen: true }), PATHS)
    expect(decision.ok && decision.plan.notes.join()).toContain('going ahead, as -AllowOpenPositions says')
  })
})

describe('the journals', () => {
  it('refuses to release a commit older than his journal — the rollback that skipped the image', () => {
    const text = refusals({ applied: [...MIGRATIONS, '0068_after.sql'] })
    expect(text).toContain('his journal holds 0068_after.sql, which bbbbbbbb does not have')
    expect(text).toContain('a rollback. Put back the image')
    expect(text).toContain('backups\\pre-migration-0068-')
    expect(text).not.toContain('Do NOT put an image back')
  })

  it('refuses a journal holding a migration the commit lacks by NAME — a renumbered file that never shipped', () => {
    // 0067_a went onto his journal from a development tree, then the file became 0067_b: newer by number, never released.
    const text = refusals({ applied: ['0001_init.sql', '0066_note1a.sql', '0067_a.sql'], targetMigrations: ['0001_init.sql', '0066_note1a.sql', '0067_b.sql'] })
    expect(text).toContain('his journal holds 0067_a.sql, which bbbbbbbb does not have')
    // Older than the target's newest: not a rollback, and an image is NOT its remedy (m-c).
    expect(text).toContain('Do NOT put an image back')
    expect(text).not.toContain('a rollback')
  })

  it('never holds his release up for the simulator journal: ahead is a note, and it is not migrated', () => {
    const decision = decideRelease(facts({ simApplied: ['0069_x.sql'] }), PATHS)
    expect(decision.ok && decision.plan.simPending).toBeNull()
    expect(decision.ok && decision.plan.notes.join()).toContain('the simulator journal holds 0069_x.sql')
    expect(decision.ok && decision.plan.notes.join()).toContain('the simulator refuses to start until then')
  })

  it('refuses where there is no journal: a release never creates one', () => {
    expect(refusals({ applied: null })).toContain(`there is no journal at ${DATA}`)
  })
})

describe('what holds 8787, and hamrah-live', () => {
  it('refuses to stop a journal that runs from elsewhere', () => {
    expect(refusals({ holder: { held: true, health: { code_root: DEV, data_root: DATA } } })).toContain(`runs from ${DEV}, not ${LIVE}`)
  })

  it('refuses something on the port that is not a journal', () => {
    expect(refusals({ holder: { held: true, health: null } })).toContain('does not answer /api/health')
  })

  it('on a first release, refuses a journal on another data root', () => {
    const elsewhere = path.resolve('/x/scratch')
    expect(refusals({ live: { state: 'absent' }, holder: { held: true, health: { data_root: elsewhere } } })).toContain(`serves ${elsewhere}`)
  })

  it('refuses a hamrah-live with changes no release made, listing them', () => {
    expect(refusals({ live: { state: 'present', worktreeOfDev: true, dirty: [' M server/main.ts'], head: FROM, liveConfigRoot: DATA } })).toContain('M server/main.ts')
  })

  it('refuses a folder that is not a worktree of this repository, or a live.json naming another journal', () => {
    expect(refusals({ live: { state: 'present', worktreeOfDev: false, dirty: [], head: FROM, liveConfigRoot: DATA } })).toContain('is not a worktree of')
    expect(refusals({ live: { state: 'present', worktreeOfDev: true, dirty: [], head: FROM, liveConfigRoot: path.resolve('/x/other') } })).toContain('live.json names')
  })
})

describe('install and build, only if needed', () => {
  it('installs when nothing is installed, when the lockfile or package.json changed, or when it cannot compare', () => {
    expect(needsInstall(false, [])).toBe(true)
    expect(needsInstall(true, ['pnpm-lock.yaml'])).toBe(true)
    expect(needsInstall(true, ['package.json'])).toBe(true)
    expect(needsInstall(true, null)).toBe(true)
    expect(needsInstall(true, ['server/main.ts', 'client/app/App.tsx'])).toBe(false)
  })

  it('builds unless every change is outside the client — anything new is rebuilt', () => {
    expect(needsBuild(null)).toBe(true)
    expect(needsBuild(['server/main.ts', 'connector/src/x.py', 'docs/a.md', 'SPEC.md', 'scripts/release.ps1'])).toBe(false)
    expect(touchesClient('client/app/App.tsx')).toBe(true)
    expect(touchesClient('shared/time.ts')).toBe(true)
    expect(touchesClient('vite.config.ts')).toBe(true)
    expect(touchesClient('server/build-id.ts')).toBe(true)
    expect(touchesClient('brand/icon.svg')).toBe(true)
  })
})

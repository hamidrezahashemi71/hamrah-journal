import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { LiveConfigRefused, type LiveConfigIo } from '../db/live-config.ts'
import { commandsFor } from './release-cli.ts'
import { releaseLayout } from './layout.ts'
import { stoppedReport } from './release-messages.ts'
import type { ReleasePlan } from './release-plan.ts'

/**
 * **What a release says after it stopped his journal and then failed** (DEPLOY-1, D-971), and **the commands it runs** —
 * both as text, so neither is ever proved by running it against his services.
 */
const DEV = path.resolve('/x/hamrah-journal')
const LAYOUT = releaseLayout(DEV, {})
const SHA = 'b'.repeat(40)
const FROM = 'a'.repeat(40)
const IMAGE = path.join(LAYOUT.dataRoot, 'backups', 'pre-migration-0067-20261112T150000Z')
const plan = (over: Partial<ReleasePlan> = {}): ReleasePlan => ({
  sha: SHA, gatedAt: 'x', first: false, create: false, repoint: false, from: FROM, pending: ['0067_next.sql'], simPending: null, install: false, build: false, notes: [], ...over,
})
const report = (stage: Parameters<typeof stoppedReport>[0]['stage'], over: Partial<ReleasePlan> = {}, image: string | null = IMAGE): string =>
  stoppedReport({ stage, plan: plan(over), layout: LAYOUT, image, cause: new Error('boom') }).join('\n')

describe('after the stop, a failure says the journal is down, why, and the way back', () => {
  it('a failed stop: nothing changed, start it again as it was', () => {
    const text = report('stop')
    expect(text).toContain('HIS JOURNAL IS STOPPED — the stop step failed: boom')
    expect(text).toContain('Nothing was checked out and nothing was migrated.')
    expect(text).toContain('install-startup.ps1 -Start')
  })

  it('a failed checkout, install or build: nothing migrated, release the commit before', () => {
    const text = report('build')
    expect(text).toContain('Nothing was migrated.')
    expect(text).toContain(`scripts\\release.ps1 ${FROM} -AllowOpenPositions`)
    expect(text).not.toContain('put the image back')
  })

  it('a failed migration or start: the image is named and goes back first, then the commit before', () => {
    for (const stage of ['migrate', 'start'] as const) {
      const text = report(stage)
      expect(text).toContain(IMAGE)
      expect(text).toContain('first put the image back')
      expect(text).toContain('anything written since the release is lost with it')
      expect(text).toContain('install-startup.ps1 -Stop')
      expect(text).toContain('hamrah.db-wal')
      expect(text.indexOf('first put the image back')).toBeLessThan(text.indexOf(`release.ps1 ${FROM}`))
    }
    expect(report('start')).toContain(path.join(LAYOUT.liveRoot, 'logs', 'journal-server.log'))
  })

  it('a health answer that is not the release says so — the journal may be up, but not this commit', () => {
    expect(report('health')).toContain('HIS JOURNAL IS NOT RUNNING THE RELEASE')
  })

  it('a first release\'s way back is the arrangement before it: live.json set aside, the dev tree\'s install-startup', () => {
    const text = report('start', { first: true, create: true, from: null, pending: [] }, null)
    expect(text).toContain(`rename ${path.join(LAYOUT.liveRoot, 'live.json')} to live.json.off`)
    expect(text).toContain('scripts\\install-startup.ps1')
    expect(text).not.toContain('release.ps1')
  })
})

describe('the commands a release runs, read without running any', () => {
  const live = LAYOUT.liveRoot
  const commands = commandsFor(live, 'node.exe')
  const script = path.join(live, 'scripts', 'install-startup.ps1')

  it('stops and starts through the LIVE checkout\'s install-startup.ps1', () => {
    expect(commands.stop).toEqual({ file: 'powershell', args: ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script, '-Stop'], cwd: live, shell: false })
    expect(commands.start.args.at(-1)).toBe('-Start')
    expect(commands.startRepointing.args.at(-1)).toBe(script)
  })

  it('installs, builds and migrates inside the live checkout — db:migrate is the live checkout\'s own', () => {
    expect(commands.install).toMatchObject({ file: 'pnpm', args: ['install', '--frozen-lockfile'], cwd: live })
    expect(commands.build).toMatchObject({ file: 'pnpm', args: ['build'], cwd: live })
    expect(commands.migrate('work')).toEqual({ file: 'node.exe', args: ['server/db/migrate-cli.ts'], cwd: live, shell: false })
    expect(commands.migrate('sim').args).toEqual(['server/db/migrate-cli.ts', '--journal', 'sim'])
  })

  it('his layout: the sibling hamrah-live, his data/, his ports — and children never inherit a scratch root or port', () => {
    const layout = releaseLayout(DEV, { HAMRAH_DATA_ROOT: 'C:\\scratch', PORT: '9999', KEEP: '1' })
    expect(layout.liveRoot).toBe(path.resolve('/x/hamrah-live'))
    expect(layout.dataRoot).toBe(path.join(DEV, 'data'))
    expect(layout.stopPorts).toEqual([8787, 18813])
    expect(layout.childEnv).toEqual({ KEEP: '1' })
  })

  it('his journal is the folder hamrah-live\\live.json names — hamrah-data after the move, outside this tree (D-973)', () => {
    const moved = path.resolve('/x/hamrah-data')
    const io: LiveConfigIo = {
      read: (file) => (file === path.resolve('/x/hamrah-live/live.json') ? JSON.stringify({ v: 1, data_root: moved }) : null),
      exists: (file) => file === path.join(moved, 'hamrah.db'),
    }
    expect(releaseLayout(DEV, {}, io).dataRoot).toBe(moved)
  })

  it('a live.json set aside while hamrah-data holds his journal is refused — never a release pointed at <dev>\\data (D-973)', () => {
    const io: LiveConfigIo = { read: () => null, exists: (file) => file === path.resolve('/x/hamrah-data/hamrah.db') }
    expect(() => releaseLayout(DEV, {}, io)).toThrow(LiveConfigRefused)
    expect(() => releaseLayout(DEV, {}, io)).toThrow(/holds his journal — refusing to point a release at/)
  })
})

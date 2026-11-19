import path from 'node:path'

import { describe, expect, it } from 'vitest'

import {
  DEAD_CONNECTOR_URL,
  FROZEN_AT_VARIABLE,
  frozenClock,
  optServerEnv,
  OptRunRefused,
  OPT_OUT,
  portRefusal,
  REPO_ROOT,
  runFolders,
  runRootRefusal,
  RUNS_ROOT,
} from './lib/harness.ts'

/**
 * **An OPT run never reaches his journal, his connector, his MetaTrader folders or a test run's port** (OPT-0).
 *
 * `opt/` measures by starting real journal servers on fixture journals. `server/main.ts`'s defaults are his desk: port
 * 8787, the connector on 18813, and `%APPDATA%`'s MetaTrader Common folder (where the prep, plans, executor and notify
 * files are). These cases are the impossibility asserted rather than documented — `server/dev/test-ports.test.ts`'s
 * rule for the gate's own ports, applied to the OPT harness.
 */

const RUN = path.join(RUNS_ROOT, 'case')

describe('portRefusal', () => {
  it.each([
    [8787, "his journal's"],
    [18813, "his MetaTrader connector's"],
    [8790, "his simulator journal's"],
    [18823, "his simulator replay's"],
  ])('refuses %i, which is %s', (port, whose) => {
    expect(portRefusal(port)).toContain(whose)
  })

  it.each([8799, 8806, 5173, 5180, 8830, 5190, 18830, 8840, 5200, 18840, 18850, 18851, 18852])('refuses %i, which a test run owns', (port) => {
    expect(portRefusal(port)).not.toBeNull()
  })

  it.each([0, 9, 80, 1023, 65_536, 4.5])('refuses %s, which is not a usable port', (port) => {
    expect(portRefusal(port)).toContain('not a usable port')
  })

  it('lets an ordinary free port through', () => {
    expect(portRefusal(47_123)).toBeNull()
  })
})

describe('runRootRefusal', () => {
  it.each([
    ['his journal', path.join(REPO_ROOT, 'data')],
    ['a test shard', path.join(REPO_ROOT, 'data-e2e', 's1')],
    ['opt/out itself', OPT_OUT],
    ['the runs folder itself', RUNS_ROOT],
    ['a sibling sharing the prefix', `${RUNS_ROOT}-evil${path.sep}x`],
    ['a climb out of it', path.join(RUNS_ROOT, '..', '..', '..', 'data')],
    ['nothing', ''],
  ])('refuses %s', (_what, root) => {
    expect(runRootRefusal(root)).not.toBeNull()
  })

  it('accepts a folder of its own under opt/out/runs/', () => {
    expect(runRootRefusal(RUN)).toBeNull()
  })
})

describe('optServerEnv', () => {
  const inherited = {
    PATH: 'C:\\bin',
    APPDATA: 'C:\\Users\\him\\AppData\\Roaming',
    HAMRAH_DATA_ROOT: path.join(REPO_ROOT, 'data'),
    HAMRAH_INSTANCE: 'SIM',
    HAMRAH_RECORDER_FOLDER: 'C:\\his\\recorder',
    hamrah_live_guard: 'on',
    [FROZEN_AT_VARIABLE]: '2026-01-01T00:00:00+03:30',
  }

  it('points every folder of his desk inside the run, and the connector at a port nothing serves', () => {
    const env = optServerEnv({ root: RUN, port: 47_123 }, inherited)
    const folders = runFolders(RUN)
    expect(env).toMatchObject({
      HAMRAH_DATA_ROOT: folders.journal,
      HAMRAH_EXPORT_ROOT: folders.exports,
      APPDATA: folders.appData,
      HAMRAH_EXEC_FOLDER: folders.exec,
      HAMRAH_PREP_FOLDER: folders.prep,
      HAMRAH_SIM_ROOT: folders.sim,
      HAMRAH_SIM_CLIENT: 'none',
      HAMRAH_CONNECTOR_URL: DEAD_CONNECTOR_URL,
      HAMRAH_LIVE_GUARD: 'off',
      HAMRAH_PLAN_LAPSE: 'off', // UX-11 item 14 (D-1030): the fixture's plans stay open
      PORT: '47123',
      PATH: 'C:\\bin',
    })
    for (const folder of Object.values(folders)) expect(runRootRefusal(folder)).toBeNull()
  })

  it('drops every inherited HAMRAH_* and a stray frozen instant', () => {
    const env = optServerEnv({ root: RUN, port: 47_123 }, inherited)
    expect(env.HAMRAH_INSTANCE).toBeUndefined()
    expect(env.HAMRAH_RECORDER_FOLDER).toBeUndefined()
    expect(env.hamrah_live_guard).toBeUndefined()
    expect(env[FROZEN_AT_VARIABLE]).toBeUndefined()
  })

  it('arms the guard only when asked, and still against the dead connector', () => {
    const env = optServerEnv({ root: RUN, port: 47_123, guard: 'on' }, inherited)
    expect(env.HAMRAH_LIVE_GUARD).toBeUndefined()
    expect(env.HAMRAH_CONNECTOR_URL).toBe(DEAD_CONNECTOR_URL)
    expect(env.HAMRAH_PLAN_LAPSE).toBe('off') // with the guard on too: the fixture's plans were written hours before its instant
  })

  it('refuses his port and his journal before anything could be spawned', () => {
    expect(() => optServerEnv({ root: RUN, port: 8787 }, inherited)).toThrow(OptRunRefused)
    expect(() => optServerEnv({ root: path.join(REPO_ROOT, 'data'), port: 47_123 }, inherited)).toThrow(OptRunRefused)
  })
})

describe('frozenClock — the preload refuses to load anywhere but an OPT run', () => {
  const good = {
    HAMRAH_DATA_ROOT: runFolders(RUN).journal,
    PORT: '47123',
    [FROZEN_AT_VARIABLE]: '2026-11-11T16:20:00+03:30',
  }

  it('pins the instant it was given', () => {
    expect(frozenClock(good)).toEqual({ ok: true, atMs: Date.parse('2026-11-11T12:50:00Z') })
  })

  it.each([
    ['his journal', { ...good, HAMRAH_DATA_ROOT: path.join(REPO_ROOT, 'data') }],
    ['a test shard', { ...good, HAMRAH_DATA_ROOT: path.join(REPO_ROOT, 'data-e2e', 's1') }],
    ['no data root', { ...good, HAMRAH_DATA_ROOT: undefined }],
    ['his port', { ...good, PORT: '8787' }],
    ['no port, which main.ts reads as his', { ...good, PORT: undefined }],
    ['the simulator', { ...good, HAMRAH_INSTANCE: 'SIM' }],
    ['no instant', { ...good, [FROZEN_AT_VARIABLE]: undefined }],
    ['an instant with no offset', { ...good, [FROZEN_AT_VARIABLE]: '2026-11-11T16:20:00' }],
    ['an instant that is not one', { ...good, [FROZEN_AT_VARIABLE]: 'yesterday+03:30' }],
  ])('refuses %s', (_what, env) => {
    expect(frozenClock(env).ok).toBe(false)
  })
})

import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { InstanceRefused, instanceOf, simRefusals } from './instance.ts'

/**
 * **A SIM journal refuses to start wherever it could reach his real one** (SIM-D2, SIM-D5, SIM-D6, D-734) — the three
 * collisions the brief names (data root, executor folder, port) and the two that follow (his connector, his recorder's
 * folder), each by itself, so a check that stopped firing is caught by name.
 */
const WORK_DATA = 'C:\\Forex Trading\\hamrah-journal\\data'
const APPDATA = 'C:\\Users\\him\\AppData\\Roaming'
const COMMON = path.join(APPDATA, 'MetaQuotes', 'Terminal', 'Common', 'Files', 'HamrahJournal')
const SIM_ROOT = 'C:\\Forex Trading\\hamrah-sim'
const OWN: NodeJS.ProcessEnv = {
  APPDATA,
  HAMRAH_CONNECTOR_URL: 'http://127.0.0.1:18823',
  HAMRAH_RECORDER_FOLDER: path.join(SIM_ROOT, 'mt5'),
  HAMRAH_EXEC_FOLDER: path.join(SIM_ROOT, 'mt5', 'exec'),
}
/** His journal after item 00's move (D-973): outside the development tree, named by hamrah-live\live.json. */
const MOVED = 'C:\\Forex Trading\\hamrah-data'
const refusals = (env: NodeJS.ProcessEnv, port = 8790, dataRoot = SIM_ROOT, served: readonly string[] = []): string[] => simRefusals(env, port, dataRoot, WORK_DATA, served)

describe('which journal this is', () => {
  it('is WORK when unset, SIM only when named so, and refused for anything else', () => {
    expect(instanceOf({})).toBe('WORK')
    expect(instanceOf({ HAMRAH_INSTANCE: ' ' })).toBe('WORK')
    expect(instanceOf({ HAMRAH_INSTANCE: 'SIM' })).toBe('SIM')
    expect(() => instanceOf({ HAMRAH_INSTANCE: 'sim ulator' })).toThrow(InstanceRefused)
  })
})

describe('a SIM journal', () => {
  it('starts with its own data root, port, replay, recorder folder and executor folder', () => {
    expect(refusals(OWN)).toEqual([])
  })

  it('refuses his data root — itself, a folder inside it, or spelt in another case', () => {
    for (const root of [WORK_DATA, path.join(WORK_DATA, 'sim'), WORK_DATA.toUpperCase()]) {
      expect(refusals(OWN, 8790, root), root).toEqual([expect.stringMatching(/data root .* is his journal's.*\(SIM-D2\)/)])
    }
  })

  it('refuses hamrah-data, which hamrah-live serves — his journal after the move, outside this tree (D-973)', () => {
    for (const root of [MOVED, path.join(MOVED, 'sim')]) {
      expect(refusals(OWN, 8790, root, [MOVED]), root).toEqual([`its data root ${root} is his journal's (${MOVED}); SIM keeps its own, set HAMRAH_DATA_ROOT (SIM-D2)`])
    }
  })

  it('refuses his port, 8787', () => {
    expect(refusals(OWN, 8787)).toEqual([expect.stringMatching(/port 8787 is his journal's/)])
  })

  it('refuses his connector: no URL (which falls back to it), or one on 18813', () => {
    expect(refusals({ ...OWN, HAMRAH_CONNECTOR_URL: '' })).toEqual([expect.stringMatching(/HAMRAH_CONNECTOR_URL is unset/)])
    expect(refusals({ ...OWN, HAMRAH_CONNECTOR_URL: 'http://127.0.0.1:18813' })).toEqual([expect.stringMatching(/18813 is his connector's/)])
    expect(refusals({ ...OWN, HAMRAH_CONNECTOR_URL: 'http://127.0.0.1' })).toEqual([expect.stringMatching(/not the replay's own port/)])
  })

  it('refuses a recorder folder or an executor folder in MetaTrader’s Common folder, or none (SIM-D6)', () => {
    expect(refusals({ ...OWN, HAMRAH_RECORDER_FOLDER: COMMON })).toEqual([expect.stringMatching(/recorder folder .* inside MetaTrader's Common folder/)])
    expect(refusals({ ...OWN, HAMRAH_EXEC_FOLDER: path.join(COMMON, 'exec').toLowerCase() })).toEqual([expect.stringMatching(/executor folder .* inside MetaTrader's Common folder/)])
    expect(refusals({ ...OWN, HAMRAH_RECORDER_FOLDER: undefined })).toEqual([expect.stringMatching(/HAMRAH_RECORDER_FOLDER is unset/)])
    expect(refusals({ ...OWN, HAMRAH_EXEC_FOLDER: '' })).toEqual([expect.stringMatching(/HAMRAH_EXEC_FOLDER is unset/)])
  })

  it('refuses to start with no APPDATA, where his Common folder could not be told apart from its own', () => {
    expect(refusals({ ...OWN, APPDATA: undefined })).toEqual([expect.stringMatching(/APPDATA is unset/)])
  })

  it('names every collision at once, so one start says all of them', () => {
    expect(refusals({ APPDATA }, 8787, WORK_DATA)).toHaveLength(5)
  })
})

import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { execFolder } from '../executor/exec-files.ts'
import { notifyFolder, RECORDER_FOLDER_ENV } from './notify-files.ts'
import { shotsFolder } from './shot-files.ts'

/**
 * **The recorder's folder: MetaTrader's Common folder, unless `HAMRAH_RECORDER_FOLDER` names the SIM one** (SIM-D6,
 * D-734). WORK never sets it, so WORK's folder is what it always was; the SIM instance sets it to its fake recorder's
 * folder, and the pictures' and the executor's folders follow — none of the three can then reach his MetaTrader.
 */
const APPDATA = 'C:\\Users\\him\\AppData\\Roaming'
const COMMON = path.join(APPDATA, 'MetaQuotes', 'Terminal', 'Common', 'Files', 'HamrahJournal')

describe('the recorder’s folder', () => {
  it('is MetaTrader’s Common folder by default — unchanged for WORK — and none without APPDATA', () => {
    expect(notifyFolder({ APPDATA })).toBe(COMMON)
    expect(shotsFolder({ APPDATA })).toBe(path.join(COMMON, 'shots'))
    expect(execFolder({ APPDATA })).toEqual({ folder: path.join(COMMON, 'exec'), override: false })
    expect(notifyFolder({})).toBeNull()
    expect(notifyFolder({ APPDATA, [RECORDER_FOLDER_ENV]: '  ' })).toBe(COMMON)
  })

  it('ignores HAMRAH_RECORDER_FOLDER in his journal — a leaked variable cannot move his recorder', () => {
    expect(notifyFolder({ APPDATA, [RECORDER_FOLDER_ENV]: 'C:\\elsewhere' })).toBe(COMMON)
  })

  it('in the SIM journal, is the named one, and the pictures and the executor follow it', () => {
    const sim = 'C:\\Forex Trading\\hamrah-sim\\mt5'
    const env = { APPDATA, HAMRAH_INSTANCE: 'SIM', [RECORDER_FOLDER_ENV]: sim }
    expect(notifyFolder(env)).toBe(path.resolve(sim))
    expect(shotsFolder(env)).toBe(path.join(path.resolve(sim), 'shots'))
    expect(execFolder(env)).toEqual({ folder: path.join(path.resolve(sim), 'exec'), override: false })
  })
})

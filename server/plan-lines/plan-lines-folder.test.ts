import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

import { prepFolder } from '../prep/files.ts'
import { planLinesFolder } from './files.ts'

/**
 * **Only his own journal writes his plans file** (PLAN-LINES-1, D-960; `data-integrity-reviewer`; rule 18): a run with
 * `HAMRAH_DATA_ROOT` set — every test, every e2e shard, every scratch copy of `data/` — inherits his `APPDATA`, and a copy
 * of his journal holds his logins and marks. `resolveExportRoot`'s rule (D-542). Red-proof: the data-root check dropped
 * from `planLinesFolder` — "is none for a journal that is not his" failed.
 */
const APPDATA = 'C:\\Users\\him\\AppData\\Roaming'
const PLAYWRIGHT = fileURLToPath(new URL('../../playwright.config.ts', import.meta.url))

describe('where the plans file is written', () => {
  it('is his Common folder’s prep\\ for his own journal — no data root named', () => {
    expect(planLinesFolder({ APPDATA })).toBe(prepFolder({ APPDATA }))
    expect(planLinesFolder({ APPDATA })).not.toBeNull()
  })

  it('is none for a journal that is not his — a data root named, and no folder of its own', () => {
    expect(planLinesFolder({ APPDATA, HAMRAH_DATA_ROOT: 'C:\\tmp\\copy-of-data' })).toBeNull()
  })

  it('is the folder a test run names, and every e2e shard names one under its own journal', () => {
    const shard = 'C:\\tmp\\data-e2e\\s1\\mt5-prep'
    expect(planLinesFolder({ APPDATA, HAMRAH_DATA_ROOT: 'C:\\tmp\\data-e2e\\s1', HAMRAH_PREP_FOLDER: shard })).toBe(path.resolve(shard))
    expect(fs.readFileSync(PLAYWRIGHT, 'utf8')).toMatch(/\n\s+HAMRAH_PREP_FOLDER: `\$\{RUN\.dataRoot\}\/mt5-prep`,\n/)
  })
})

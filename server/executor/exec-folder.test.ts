import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

import { E2E_DATA_ROOT } from '../db/e2e-root.ts'
import { EXEC_FOLDER_ENV, execFolder } from './exec-files.ts'

/**
 * **No test run can write into his MetaTrader folder** (EXEC-1, D-707; rule 18). The executor's folder is his real
 * `…\Common\Files\HamrahJournal\exec\` unless `HAMRAH_EXEC_FOLDER` names another — and every e2e shard's server must be
 * given one under its own journal, or a spec's send would put a request where his EA reads.
 */
const CONFIG = fileURLToPath(new URL('../../playwright.config.ts', import.meta.url))

describe('the executor’s folder', () => {
  it('is the recorder’s folder’s exec\\ by default, and the override when one is set', () => {
    const appData = 'C:\\Users\\him\\AppData\\Roaming'
    expect(execFolder({ APPDATA: appData })).toEqual({ folder: path.join(appData, 'MetaQuotes', 'Terminal', 'Common', 'Files', 'HamrahJournal', 'exec'), override: false })
    expect(execFolder({ APPDATA: appData, [EXEC_FOLDER_ENV]: 'data-e2e/s1/mt5-exec' })).toEqual({ folder: path.resolve('data-e2e/s1/mt5-exec'), override: true })
    expect(execFolder({})).toBeNull()
  })

  it('is set for every e2e shard’s server, under that shard’s own journal', () => {
    const config = fs.readFileSync(CONFIG, 'utf8')
    expect(config).toMatch(/\n\s+HAMRAH_EXEC_FOLDER: `\$\{RUN\.dataRoot\}\/mt5-exec`,\n/)
    // RUN.dataRoot is a shard root — `test-ports.test.ts` holds that every one is under data-e2e/.
    expect(E2E_DATA_ROOT).toMatch(/data-e2e$/)
  })
})

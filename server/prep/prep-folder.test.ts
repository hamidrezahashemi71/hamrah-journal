import fs from 'node:fs'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

/**
 * **No test run reads his prep folder** (PREP-1, D-939; rule 18) — every e2e shard's server is given one under its own
 * journal, as the executor's folder is (`server/executor/exec-folder.test.ts`).
 */
const CONFIG = fileURLToPath(new URL('../../playwright.config.ts', import.meta.url))

describe('the prep folder of a test run', () => {
  it('is set for every e2e shard’s server, under that shard’s own journal', () => {
    expect(fs.readFileSync(CONFIG, 'utf8')).toMatch(/\n\s+HAMRAH_PREP_FOLDER: `\$\{RUN\.dataRoot\}\/mt5-prep`,\n/)
  })
})

import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { ROOT, sourceFilesUnder } from '../../shared/source-files.ts'

/**
 * **The day's end is final — nothing of the product takes it back** (PAUSE-1 Q1 = B, his ruling of 2026-11-25 17:27; D-1123
 * amending D-683). The route went; `deleteDayEnd` stays only to set the tests' scenes. data-integrity-reviewer (2026-12-02,
 * MINOR 1): a later caller — a rewind, a repair — would leave a pause ended by a stop that no longer exists, on a day E-6 already
 * swept. Until a trigger holds it in the schema (said for the owner: a migration of its own), no non-test file may call it.
 *
 * Red-proof, against this file alone: a call put back into the day-mood routes — this case went red.
 */
describe('deleteDayEnd', () => {
  it('has no caller outside the tests', () => {
    const callers = ['server', 'client', 'shared'].flatMap((tree) => sourceFilesUnder(tree))
      .filter((path) => !/\.test\.tsx?$/.test(path) && path !== 'server/repository/day-ends.ts')
      .filter((path) => /\bdeleteDayEnd\b/.test(readFileSync(join(ROOT, path), 'utf8')))
    expect(callers).toEqual([])
  }, 60_000)
})

import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { ROOT, sourceFilesUnder } from '../../shared/source-files.ts'

/**
 * **The pause's refusal has one door** (PAUSE-1, D-1120; scope-warden's condition 2): `assertBornAllowed` is called in
 * `createCardNow` alone — never in `createCard`, `assertCreateAllowed`, the day sync, the simulator's player or a restore,
 * which must never be refused by a pause (their own tests: `pause-births`, `day-sync`).
 */
describe('assertBornAllowed', () => {
  it('has exactly one caller: the card create route’s createCardNow', () => {
    const callers = sourceFilesUnder('server')
      .filter((path) => !/\.test\.ts$/.test(path) && path !== 'server/repository/day-pauses.ts')
      .filter((path) => /\bassertBornAllowed\s*\(/.test(readFileSync(join(ROOT, path), 'utf8')))
    expect(callers).toEqual(['server/http/card-write-routes.ts'])
  }, 60_000)
})

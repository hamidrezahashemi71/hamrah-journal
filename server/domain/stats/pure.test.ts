import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { ROOT, sourceFilesUnder } from '../../../shared/source-files.ts'

/**
 * **The statistics are pure** (CLAUDE.md rule 8; scope-warden on STATS-1A): nothing under `server/domain/stats/` reads a
 * file, a table or the clock, or names a card kind — so the report is a function of the datasets alone, and a parse of
 * the export gives the page's every figure. The guard reads the import lines and the code, comments left out.
 */
const FORBIDDEN_IMPORTS = [/^node:/, /(^|\/)db\//, /(^|\/)repository\//, /(^|\/)http\//, /(^|\/)analytics\//, /better-sqlite3/, /^fs$/]
const FORBIDDEN_CODE: readonly [RegExp, string][] = [
  [/\bDate\.now\s*\(/, 'Date.now()'],
  [/new Date\(\s*\)/, 'new Date() with no instant'],
  [/\bswitch\s*\(/, 'a switch'],
  [/\.prepare\s*\(/, 'SQL'],
  // STATS-1C (D-986): the bootstrap is seeded — the same journal gives the same interval, so no unseeded randomness.
  [/\bMath\.random\s*\(/, 'Math.random()'],
]

const code = (text: string): string => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

describe('server/domain/stats', () => {
  const files = sourceFilesUnder('server/domain/stats').filter((file) => !file.endsWith('.test.ts'))

  it('imports no file system, database, repository, route or analytics reader', () => {
    expect(files.length).toBeGreaterThan(0)
    const found = files.flatMap((file) =>
      [...readFileSync(join(ROOT, file), 'utf8').matchAll(/^import\s[^'"]*['"]([^'"]+)['"]/gm)]
        .map((match) => match[1] ?? '')
        .filter((specifier) => FORBIDDEN_IMPORTS.some((pattern) => pattern.test(specifier)))
        .map((specifier) => `${file}: ${specifier}`))
    expect(found).toEqual([])
  })

  it('reads no clock, runs no SQL, draws no unseeded random number and switches on nothing', () => {
    const found = files.flatMap((file) => {
      const text = code(readFileSync(join(ROOT, file), 'utf8'))
      return FORBIDDEN_CODE.filter(([pattern]) => pattern.test(text)).map(([, what]) => `${file}: ${what}`)
    })
    expect(found).toEqual([])
  })
})

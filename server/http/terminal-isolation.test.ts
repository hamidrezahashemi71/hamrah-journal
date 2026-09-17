import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'

import ts from 'typescript'
import { expect, it } from 'vitest'

import { ROOT } from '../../shared/source-files.ts'

/**
 * **The journal cannot depend on MetaTrader, by construction** (day 16, D-241).
 *
 * `createApp` is every route the journal had before the MetaTrader phase. If nothing it imports — directly or
 * through any chain — reaches the connector adapter, then no journal path can read the terminal, wait on it,
 * or fail because it is absent. The terminal route is mounted beside it by `main.ts`, and only there.
 *
 * This walks the real import graph from `server/http/app.ts`, so it fails the day someone hands the source to
 * `createApp` "just to read it once". Proven red on day 16 by importing the adapter into `app.ts`.
 */

const START = 'server/http/app.ts'
const FORBIDDEN = ['server/terminal/', 'server/http/terminal.ts']

function reachableFrom(start: string): string[] {
  const seen = new Set<string>()
  const visit = (path: string): void => {
    if (seen.has(path)) return
    seen.add(path)
    const imports = ts.preProcessFile(readFileSync(join(ROOT, path), 'utf8'), true, true).importedFiles
    for (const { fileName } of imports) {
      if (!fileName.startsWith('.')) continue
      const absolute = resolve(dirname(join(ROOT, path)), fileName)
      if (!absolute.endsWith('.ts') || !existsSync(absolute)) continue
      visit(relative(ROOT, absolute).split(sep).join('/'))
    }
  }
  visit(start)
  return [...seen]
}

it('reaches the rest of the server from app.ts — the walk is not scanning nothing', () => {
  const reached = reachableFrom(START)
  expect(reached).toContain('server/repository/cards.ts')
  expect(reached).toContain('shared/card-kinds/index.ts')
})

it('reaches nothing that can read the MetaTrader connector', () => {
  const leaks = reachableFrom(START).filter((path) => FORBIDDEN.some((forbidden) => path.startsWith(forbidden)))
  expect(leaks, 'createApp must not be able to reach the connector (D-241)').toEqual([])
})

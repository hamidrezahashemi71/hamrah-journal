import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { MT5_ALLOWED, MT5_CLIENT_FILE } from './connector-guard.ts'
import { ROOT } from './source-files.ts'

/**
 * **The allow-list the connector reports on `/health` cannot lie** (D-308).
 *
 * `MT5_CALLS` in `mt5_client.py` is what a running connector says it can call. A hand-written list could
 * drift from the code, so it is held to two things at once: the guard's own `MT5_ALLOWED`, and the
 * `mt5.<name>` calls actually written in that file. Add a call without adding it here, or list one the
 * file never makes, and this goes red.
 */
const source = readFileSync(join(ROOT, MT5_CLIENT_FILE), 'utf8')

function reportedList(): string[] {
  const block = /MT5_CALLS: tuple\[str, \.\.\.\] = \(([^)]*)\)/.exec(source)?.[1]
  if (block === undefined) throw new Error(`no MT5_CALLS tuple in ${MT5_CLIENT_FILE}`)
  return [...block.matchAll(/"([a-z_]+)"/g)].map((match) => match[1] ?? '')
}

describe('the allow-list /health reports', () => {
  it('is exactly the guard’s MT5_ALLOWED, in order', () => {
    expect(reportedList()).toEqual([...MT5_ALLOWED])
  })

  it('is exactly the MetaTrader functions mt5_client.py calls', () => {
    const called = new Set([...source.matchAll(/\bmt5\.([a-z_]+)/g)].map((match) => match[1] ?? ''))
    expect(new Set(reportedList())).toEqual(called)
  })
})

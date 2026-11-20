import { describe, expect, it } from 'vitest'

import { CONNECTOR, EXECUTOR_EA, PREP_INDICATOR, RECORDER } from '../../../shared/modules/artifacts.ts'
import { MANIFESTS } from '../../../shared/modules/registry.ts'
import { rowsOf, seenOf, type ExecutorRead } from './rows.ts'

/**
 * **What «افزونه‌ها» says, decided** (MOD-1, D-1058): the version seen is only what the journal reads — the executor
 * EA's heartbeat for the page's account — and every other artifact says why it has none, never a blank.
 */
const read = (login: number | null, version: string | null): ExecutorRead => ({ state: 'read', login, version })

describe('the version seen', () => {
  it('is the executor EA’s heartbeat for the account’s login', () => {
    expect(seenOf(EXECUTOR_EA, read(53196379, '1.02'))).toEqual({ state: 'version', version: '1.02', login: 53196379 })
    expect(seenOf(EXECUTOR_EA, read(53196379, null))).toEqual({ state: 'not-running', login: 53196379 })
    expect(seenOf(EXECUTOR_EA, read(null, null))).toEqual({ state: 'no-login' })
  })

  it('says the read’s own state while there is no answer', () => {
    expect(seenOf(EXECUTOR_EA, { state: 'no-account' })).toEqual({ state: 'no-account' })
    expect(seenOf(EXECUTOR_EA, { state: 'reading' })).toEqual({ state: 'reading' })
    expect(seenOf(EXECUTOR_EA, { state: 'failed' })).toEqual({ state: 'failed' })
  })

  it('is never guessed for what reports none, or what the journal does not read', () => {
    for (const executor of [read(53196379, '1.02'), { state: 'failed' } as const]) {
      expect(seenOf(RECORDER, executor)).toEqual({ state: 'reports-none' })
      expect(seenOf(PREP_INDICATOR, executor)).toEqual({ state: 'reports-none' })
      expect(seenOf(CONNECTOR, executor)).toEqual({ state: 'not-read' })
    }
  })
})

describe('the rows', () => {
  it('are the registry’s areas in its order, each with its hosts and its programs', () => {
    const rows = rowsOf(MANIFESTS, read(53196379, '1.02'))
    expect(rows.map((row) => row.id)).toEqual(MANIFESTS.map((one) => one.id))
    expect(rows.find((row) => row.id === 'ai')?.hosts).toEqual(['api.anthropic.com'])
    expect(rows.find((row) => row.id === 'journal')).toEqual({ id: 'journal', hosts: [], needs: [] })
    expect(rows.find((row) => row.id === 'metatrader')?.needs.map((need) => [need.name, need.seen.state])).toEqual([['hamrah-journal-connector', 'not-read'], ['HamrahRecorder', 'reports-none']])
    expect(rows.find((row) => row.id === 'executor')?.needs).toEqual([{ artifact: 'executor-ea', name: 'HamrahExecutor', minimum: '1.02', seen: { state: 'version', version: '1.02', login: 53196379 } }])
  })
})

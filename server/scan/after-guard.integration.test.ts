import path from 'node:path'

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import type { GuardStatus } from '../../shared/live-guard/status.ts'
import type { Account } from '../../shared/schemas/account.ts'
import { afterGuardOf } from '../live/guard-listener.ts'
import { rememberingPositions } from '../live/last-positions.ts'
import { loopTick } from '../live/loop.ts'
import { getInboxRow } from '../repository/plan-inbox.ts'
import type { QuoteReading } from '../terminal/quote-source.ts'
import { blockText, leave, openFileDoor, planFile } from '../test-support/scan-inbox.ts'
import { barsStub, makeExportRoot, NOW_MS, quoteOf, quoteStub, seedScanAccount, snapshotOf, stateIn, turnOn, watching } from '../test-support/scan-look.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createScanListener, type ScanListener } from './listener.ts'

/**
 * **The snapshot after the guard, as `mount.ts` wires it** (SCAN-1 commit 4, D-1194; the plan's §1.4, written BEFORE the
 * writer's body, by scope-warden's ruling): the scan listener is one of `loopTick`'s `after` items through `afterGuardOf`,
 * handed the status the guard's tick LEFT and the guard's own last `/live` answer (`rememberingPositions`' `lastSnapshot()`)
 * — it reads `/live` never itself. **It starts its look and returns**: the tick resolves while the look's first quote is
 * still unanswered, so its reads never stand in front of the next tick's `/live`. A look that throws, at once or later, is
 * reported; the guard's next tick, the fills listener beside it and the status are whole.
 *
 * Red-proofed against this file alone: the listener awaiting its look (the tick waits on the unanswered quote — red).
 */
const originalTz = process.env.TZ
beforeAll(() => { process.env.TZ = 'Asia/Tehran' })
afterAll(() => { process.env.TZ = originalTz })

let temp: TempDb
let exportRoot: ReturnType<typeof makeExportRoot>
let account: Account
beforeEach(() => {
  temp = makeTempDb()
  exportRoot = makeExportRoot()
  account = seedScanAccount(temp.db)
  turnOn(temp.db, account.id, exportRoot.folder)
})
afterEach(() => {
  temp.cleanup()
  exportRoot.cleanup()
})

const NOW = new Date(NOW_MS)

function listenerWith(quotes = quoteStub(), reported: unknown[] = []): ScanListener {
  return createScanListener({
    db: temp.db, exportRoot: exportRoot.root, journalRoots: [temp.dataRoot], quotes, bars: barsStub(), calendar: { of: () => null },
    sim: false, language: () => 'fa', clock: () => NOW_MS, report: (cause) => reported.push(cause), log: () => undefined,
  })
}

describe('the snapshot after the guard', () => {
  it('is handed the status the guard’s tick left and the guard’s own last /live answer — and writes what it was handed', async () => {
    let status: GuardStatus = { state: 'starting' }
    const live = rememberingPositions({ readLive: () => Promise.resolve({ state: 'present', snapshot: snapshotOf().snapshot }) }, () => Date.parse('2026-12-09T13:42:03+03:30'))
    const listener = listenerWith()
    const heard: GuardStatus[] = []
    const tick = loopTick({
      passes: [], on: true, report: () => undefined,
      guard: { tick: async () => { await live.readLive(); status = watching(account) } },
      after: afterGuardOf([{ afterGuard: (_now, seen) => { heard.push(seen.status) } }, listener], () => ({ status, live: live.lastSnapshot() }), () => NOW),
    })
    await tick()
    await listener.idle()
    expect(heard.map((one) => one.state)).toEqual(['watching'])
    const state = stateIn(exportRoot.folder)
    expect(state?.status).toBe('LIVE')
    // The account is the guard's own read; the connection's moment and the risk are the status the tick left.
    expect(state?.account).toEqual({ login: 53_270_668, currency: 'USD', type: 'PROP', balance: '10134.20', equity: '10101.80', read_at: '2026-12-09T13:42:03+03:30' })
    expect(state?.connection).toEqual({ state: 'WATCHING', last_read_at: '2026-12-09T13:42:03+03:30' })
    expect((state?.risk as { left: string }).left).toBe('177.00')
  })

  it('starts its look and returns: the tick resolves while the look’s first quote is still unanswered', async () => {
    let answer: (reading: QuoteReading) => void = () => undefined
    const asked: string[] = []
    // Quote A is held unanswered; quote B, after the bars, answers at once.
    const quotes = { readQuote: (symbol: string) => { asked.push(symbol); return asked.length > 1 ? Promise.resolve(quoteOf()) : new Promise<QuoteReading>((resolve) => { answer = resolve }) } }
    const listener = listenerWith({ ...quoteStub(), readQuote: quotes.readQuote })
    const tick = loopTick({
      passes: [], on: true, report: () => undefined, guard: { tick: () => Promise.resolve() },
      after: afterGuardOf([listener], () => ({ status: watching(account), live: snapshotOf() }), () => NOW),
    })
    await expect(tick()).resolves.toBeUndefined()
    // Let the look reach its first read — the tick is long over.
    for (let turn = 0; turn < 50 && asked.length === 0; turn += 1) await new Promise((resolve) => { setImmediate(resolve) })
    expect(asked).toEqual(['XAUUSD'])
    expect(stateIn(exportRoot.folder)).toBeNull()
    answer(quoteOf())
    await listener.idle()
    expect(stateIn(exportRoot.folder)?.status).toBe('LIVE')
  })

  it('that throws at once is reported, and the guard’s next tick, the fills listener and the status are whole', async () => {
    const reported: unknown[] = []
    const fills: string[] = []
    let guardTicks = 0
    const listener = listenerWith()
    temp.db.close() // every read of the journal now throws — inside the listener's own first line
    const status = watching(account)
    const tick = loopTick({
      passes: [], on: true, report: (cause) => reported.push(cause),
      guard: { tick: () => { guardTicks += 1; return Promise.resolve() } },
      after: [() => { fills.push('fills') }, ...afterGuardOf([listener], () => ({ status, live: snapshotOf() }), () => NOW)],
    })
    await expect(tick()).resolves.toBeUndefined()
    await expect(tick()).resolves.toBeUndefined()
    expect(guardTicks).toBe(2)
    expect(fills).toEqual(['fills', 'fills'])
    expect(reported).toHaveLength(2)
    expect(status.state).toBe('watching')
  })

  it('reads the plan folder beside it, whatever MetaTrader says — and nothing with the guard off (D-1270)', async () => {
    const inbox = path.join(exportRoot.root, 'plan-inbox')
    openFileDoor(temp.db, account.id, inbox)
    const name = leave(inbox, planFile('121000'), blockText(), NOW_MS)
    const listener = listenerWith()
    const after = async (status: GuardStatus): Promise<void> => {
      listener.afterGuard(NOW, { status, live: null })
      await listener.idle()
    }
    await after({ state: 'off' })
    expect(getInboxRow(temp.db, name)).toBeNull()
    await after({ state: 'absent', reason: 'terminal' })
    expect(getInboxRow(temp.db, name)?.state).toBe('READY')
  })

  it('whose look fails later is reported by the listener itself, and the next minute’s look runs', async () => {
    const reported: unknown[] = []
    const quotes = quoteStub()
    let failed = false
    const failOnce = { ...quotes, readQuote: (symbol: string) => (failed ? quotes.readQuote(symbol) : ((failed = true), Promise.reject(new Error('the connector went away mid-read')))) }
    let nowMs = NOW_MS
    const listener = createScanListener({
      db: temp.db, exportRoot: exportRoot.root, journalRoots: [temp.dataRoot], quotes: failOnce, bars: barsStub(), calendar: { of: () => null },
      sim: false, language: () => 'fa', clock: () => nowMs, report: (cause) => reported.push(cause), log: () => undefined,
    })
    let guardTicks = 0
    const tick = loopTick({
      passes: [], on: true, report: () => undefined, guard: { tick: () => { guardTicks += 1; return Promise.resolve() } },
      after: afterGuardOf([listener], () => ({ status: watching(account, new Date(nowMs - 2_000).toISOString()), live: snapshotOf(undefined, nowMs - 2_000) }), () => new Date(nowMs)),
    })
    await tick()
    await listener.idle()
    expect(stateIn(exportRoot.folder)).toBeNull()
    nowMs += 60_000
    await tick()
    await listener.idle()
    expect(guardTicks).toBe(2)
    expect(reported.map((cause) => (cause as Error).message)).toEqual(['the connector went away mid-read'])
    expect(stateIn(exportRoot.folder)?.status).toBe('LIVE')
  })
})

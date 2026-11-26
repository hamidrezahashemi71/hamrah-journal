import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { ROOT } from '../../shared/source-files.ts'
import { startTestReplay, type TestReplay } from '../test-support/replay.ts'
import { lateItems, stampsOf } from './look-ahead.ts'
import { identityOf, normalised, readRecording, SIM_IDENTITY, type Exchange } from './recording.ts'

/**
 * **The replay connector's contract, proved on a recording of the real one** (SIM-0, HAMRAH_SIM_SPEC.md, D-723).
 *
 * Each fixture under `server/sim/fixtures/` is what the real connector answered on a real day, anonymised. The replay
 * under test, with its clock set to each exchange's own, must answer that request as the real connector did (SIM-C10)
 * and serve nothing later than the clock (SIM-L). **`replayUnderTest` is the one line SIM-1 changed**: SIM-0's
 * test-only stub became the Python replay connector (`sim/replay/`), started on a test port with the recording as its
 * market (`tape.py`, D-730) — the real connector's code over the simulated terminal, its clock set over HTTP.
 */
const replayUnderTest = (fixture: string): Promise<TestReplay> => startTestReplay({ tape: fixture })

const asLastAnsweredBy = (exchanges: readonly Exchange[], asked: Exchange): Exchange => exchanges
  .filter((one) => one.path === asked.path && one.query === asked.query && one.clock_unix === asked.clock_unix)
  .at(-1) ?? asked

/**
 * **The keys the real connector has added to its answers since a recording was taken** — each named with its D-row (the
 * owner's ruling of 2026-11-26 on EXEC-SENT-1's commit 1). A recording is what that day's connector said and is never
 * edited; a key it could not hold is set aside, on the replay's side only and only when the recorded answer lacks it —
 * every other key is compared exactly, and each added key is held by its own exact assertion below.
 */
const ADDED_SINCE: Readonly<Record<string, readonly string[]>> = {
  '/deals': ['connected'], // D-1101: whether the terminal held its broker when it read the orders
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

/** The replay's answer as the recording can judge it: without a key added since, when the recorded answer lacks it. */
function asRecordable(path: string, replayed: unknown, recorded: unknown): unknown {
  const added = ADDED_SINCE[path] ?? []
  if (!isRecord(replayed) || !isRecord(recorded)) return replayed
  return Object.fromEntries(Object.entries(replayed).filter(([key]) => !added.includes(key) || key in recorded))
}

const FIXTURES = join(ROOT, 'server', 'sim', 'fixtures')
const recordings = readdirSync(FIXTURES).filter((name) => name.endsWith('.jsonl'))

it('has a recording of the real connector to hold the replay to', () => {
  expect(recordings.length).toBeGreaterThan(0)
})

describe.each(recordings)('%s', (name) => {
  const exchanges = readRecording(readFileSync(join(FIXTURES, name), 'utf8'))
  let replay: TestReplay

  beforeAll(async () => { replay = await replayUnderTest(join(FIXTURES, name)) })
  afterAll(async () => { await replay.close() })

  it('is a fixture: every exchange has its clock, and it is anonymised (SIM-C12)', () => {
    expect(exchanges.filter((exchange) => exchange.clock_unix === null).map((exchange) => exchange.seq)).toEqual([])
    expect(identityOf(exchanges)).toEqual(SIM_IDENTITY)
  })

  it('records every endpoint the journal reads on a trading day, each answered 200', () => {
    const answered = new Set(exchanges.filter((exchange) => exchange.status === 200).map((exchange) => exchange.path))
    expect([...answered].sort()).toEqual(['/bars', '/deals', '/live', '/quote', '/recorder-events', '/snapshot', '/symbol'])
  })

  it('every answer parses as the journal reads it — the recording is the real contract (SIM-C1…C8)', () => {
    for (const exchange of exchanges.filter((each) => each.status === 200)) {
      expect(() => stampsOf(exchange.path, exchange.body), `#${String(exchange.seq)} ${exchange.path}`).not.toThrow()
    }
  })

  it('the replay answers every request as the real connector did, at that request’s clock (SIM-C10)', async () => {
    for (const exchange of exchanges) {
      await replay.setClock(exchange.clock_unix ?? 0)
      const response = await fetch(`${replay.url}${exchange.path}${exchange.query}`, { method: 'GET', redirect: 'error' })
      const label = `#${String(exchange.seq)} ${exchange.path}${exchange.query}`
      // SIM-K5: the connector's last answer to this request by this clock — itself, or a later one in the same second.
      const expected = asLastAnsweredBy(exchanges, exchange)
      expect(response.status, label).toBe(expected.status)
      const recorded = normalised(exchange.path, expected.body)
      expect(asRecordable(exchange.path, normalised(exchange.path, await response.text()), recorded), label).toEqual(recorded)
    }
  })

  /**
   * **`connected` on every /deals answer, exactly as the terminal is** (EXEC-SENT-1, D-1101) — the key SIM-C10 sets aside
   * for a recording taken before it: the tape's terminal is the recording's /snapshot, so the replay must say what that
   * snapshot says. Red-proof, this file alone: the connector's `connected` hard-coded false — this case went red.
   */
  it('the replay says on every /deals answer whether its terminal held its broker, as the recording’s terminal did (D-1101)', async () => {
    const snapshot = exchanges.find((exchange) => exchange.path === '/snapshot' && exchange.status === 200)
    if (snapshot === undefined) throw new Error('the recording has no /snapshot')
    const terminal: unknown = (JSON.parse(snapshot.body) as { terminal?: unknown }).terminal
    const connected = isRecord(terminal) ? terminal.connected : undefined
    expect(typeof connected).toBe('boolean')
    const deals = exchanges.filter((exchange) => exchange.path === '/deals' && exchange.status === 200)
    expect(deals.length).toBeGreaterThan(0)
    for (const exchange of deals) {
      await replay.setClock(exchange.clock_unix ?? 0)
      const response = await fetch(`${replay.url}${exchange.path}${exchange.query}`, { method: 'GET', redirect: 'error' })
      const answer: unknown = JSON.parse(await response.text())
      expect(isRecord(answer) ? answer.connected : undefined, `#${String(exchange.seq)} ${exchange.path}${exchange.query}`).toBe(connected)
    }
  })

  it('the replay serves nothing later than its clock (SIM-L1…L7)', async () => {
    for (const exchange of exchanges) {
      const clock = exchange.clock_unix ?? 0
      await replay.setClock(clock)
      const response = await fetch(`${replay.url}${exchange.path}${exchange.query}`, { method: 'GET', redirect: 'error' })
      const served = { path: exchange.path, status: response.status, body: await response.text() }
      expect(lateItems(served, clock), `#${String(exchange.seq)} at ${String(clock)}`).toEqual([])
    }
  })
})

import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { parseArgs } from 'node:util'

import { brokerDayOfUnix } from '../../shared/broker-day.ts'
import { ROOT } from '../../shared/source-files.ts'
import { dealWindowFor } from '../http/deal-windows.ts'
import { TerminalSnapshotSchema } from '../../shared/schemas/terminal.ts'
import { clockOf, offsetFloorMs, readOnce, readRecording, toFixture, writeRecording, type Exchange } from '../sim/recording.ts'
import { DEFAULT_CONNECTOR_URL } from '../terminal/connector.ts'

/**
 * **`pnpm sim:record --minutes <N> [--symbol XAUUSD] [--fixture]`: a recording of the real connector** (SIM-0,
 * HAMRAH_SIM_SPEC.md §7). The owner runs it during the session window with the connector up; nothing else is needed.
 *
 * It makes **the journal's own reads, itself, at the guard's cadence and never faster** — `/live` and `/quote` every
 * 5 s; `/bars` (the last hour), `/deals` (`dealWindowFor` today) and `/recorder-events` once a minute; `/snapshot` and
 * `/symbol` once — GET only, through `readOnce`. It is not a proxy in front of his journal: that would mean restarting
 * the journal onto it (CLAUDE.md rule 18). Each answer is appended as it arrives, so a stopped run keeps what it read.
 * Raw recordings go to `research/sim/recordings/<date>/` (git-ignored) only; `--fixture` adds the anonymised copy.
 */

const TICK_MS = 5_000
const TICKS_PER_MINUTE = 12
const HOUR_SECONDS = 3_600
/** As `brokerClockFrom`'s: no broker's zone is further from his than this; a quote implying more is stale (SIM-K4). */
const MAX_OFFSET_MS = 14 * HOUR_SECONDS * 1000
const RECORDINGS = join(ROOT, 'research', 'sim', 'recordings')

async function main(): Promise<number> {
  const { values } = parseArgs({ options: { minutes: { type: 'string' }, symbol: { type: 'string', default: 'XAUUSD' }, fixture: { type: 'boolean', default: false } } })
  const minutes = Number(values.minutes)
  if (!Number.isSafeInteger(minutes) || minutes < 1 || minutes > 360) {
    console.error('usage: pnpm sim:record --minutes <1-360> [--symbol XAUUSD] [--fixture]')
    return 2
  }
  const symbol = values.symbol
  const baseUrl = process.env.HAMRAH_CONNECTOR_URL ?? DEFAULT_CONNECTOR_URL
  const exchanges: Exchange[] = []
  let floorMs: number | null = null
  let file: string | null = null

  const record = async (path: string, query = ''): Promise<Exchange> => {
    const read = await readOnce(fetch, baseUrl, { seq: exchanges.length, path, query }, () => Date.now())
    const floor = offsetFloorMs(read)
    if (floor !== null) floorMs = Math.max(floorMs ?? floor, floor)
    const exchange = { ...read, clock_unix: floorMs === null ? null : clockOf(read.received_host_ms, floorMs) }
    exchanges.push(exchange)
    if (file === null && exchange.clock_unix !== null) {
      const folder = join(RECORDINGS, brokerDayOfUnix(exchange.clock_unix))
      mkdirSync(folder, { recursive: true })
      file = join(folder, `recording-${String(exchange.received_host_ms)}.jsonl`)
      appendFileSync(file, writeRecording(exchanges.slice(0, -1)))
    }
    if (file !== null) appendFileSync(file, writeRecording([exchange]))
    return exchange
  }

  // The quote first: the clock is measured from it, so every later answer has one.
  const first = await record('/quote', `?name=${encodeURIComponent(symbol)}`)
  if (first.clock_unix === null || floorMs === null || Math.abs(floorMs) > MAX_OFFSET_MS) {
    console.error(`the first quote did not measure the broker's clock (status ${String(first.status)}, offset ${String(floorMs)} ms): is the market open and the terminal connected?`)
    return 1
  }
  const snapshot = await record('/snapshot')
  const account = TerminalSnapshotSchema.parse(JSON.parse(snapshot.body)).account.number
  await record('/symbol', `?name=${encodeURIComponent(symbol)}`)

  for (let tick = 0; tick < minutes * TICKS_PER_MINUTE; tick += 1) {
    const started = Date.now()
    await record('/live')
    const quote = await record('/quote', `?name=${encodeURIComponent(symbol)}`)
    if (tick % TICKS_PER_MINUTE === 0 && quote.clock_unix !== null) {
      const minute = Math.floor(quote.clock_unix / 60) * 60
      await record('/bars', `?${new URLSearchParams({ symbol, from: String(minute - HOUR_SECONDS), to: String(minute) }).toString()}`)
      const window = dealWindowFor(brokerDayOfUnix(quote.clock_unix))
      await record('/deals', `?from=${String(window.from)}&to=${String(window.to)}`)
      await record('/recorder-events', `?account=${String(account)}`)
    }
    await sleep(Math.max(0, TICK_MS - (Date.now() - started)))
  }

  console.log(`${String(exchanges.length)} exchanges recorded to ${file ?? '?'}`)
  if (values.fixture && file !== null) {
    const fixture = toFixture(readRecording(readFileSync(file, 'utf8')))
    const target = join(ROOT, 'server', 'sim', 'fixtures', `${brokerDayOfUnix(first.clock_unix)}.jsonl`)
    mkdirSync(join(ROOT, 'server', 'sim', 'fixtures'), { recursive: true })
    writeFileSync(target, writeRecording(fixture), { flag: 'wx' }) // a second run the same day never replaces the first
    console.log(`the anonymised fixture is ${target}`)
  }
  return 0
}

try {
  process.exitCode = await main()
} catch (cause: unknown) {
  console.error(cause instanceof Error ? cause.message : cause)
  process.exitCode = 1
}

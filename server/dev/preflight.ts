import net from 'node:net'
import { pathToFileURL } from 'node:url'

import { CONNECTOR_PORT, DEFAULT_SHARDS, JOURNAL_SERVER_PORT, testShards, type TestShard } from './test-ports.ts'

/**
 * **What is already running on this machine, said out loud before a test run starts — and left alone.**
 *
 * On 2026-10-07 the journal server and the MetaTrader connector were both killed, twice, inside
 * `pnpm verify` runs; the `-Start` that followed applied migration 0012 to his real journal before
 * verify had passed (D-291, and D-290's correction). Nothing was wrong with the machine. What was wrong
 * was a belief — that a test run needed port 8787 — and a remedy chosen to act on it.
 *
 * The suite has had its own API port since D-070 and now has its own everything. So this exists to
 * replace the belief with a printed fact, at the moment it would otherwise be guessed:
 *
 * - it **reports** his services, named, and says they are being left running;
 * - it **refuses** only if a port *this run* needs is taken, which is the only kind of clash a test
 *   run has any business caring about;
 * - it **never stops, signals, connects to or reuses** anything of his.
 *
 * ## "Never reuses 8787", and what this does instead
 *
 * Detection is a `listen()` that is expected to fail. Nothing is sent, no connection is opened, and the
 * process holding the port is not notified in any way — the kernel answers `EADDRINUSE` and that is the
 * whole interaction. It is the only way to ask the question without shelling out to a
 * platform-specific tool, and it is strictly less contact than a TCP connect would be. No socket of
 * ours ever ends up *on* his port, which is what the rule is about.
 */
export interface WatchedService {
  readonly name: string
  readonly port: number
}

export const LIVE_SERVICES: readonly WatchedService[] = [
  { name: 'the journal server (serving his real journal — the folder hamrah-live\\live.json names)', port: JOURNAL_SERVER_PORT },
  { name: 'the MetaTrader connector', port: CONNECTOR_PORT },
]

export interface PreflightReport {
  readonly ok: boolean
  readonly lines: readonly string[]
}

/** Held by someone else? A failed bind, which cannot disturb whoever holds it. */
export async function isHeld(port: number, host = '127.0.0.1'): Promise<boolean> {
  return new Promise<boolean>((resolve, reject) => {
    const probe = net.createServer()
    probe.once('error', (cause: NodeJS.ErrnoException) => {
      if (cause.code === 'EADDRINUSE' || cause.code === 'EACCES') resolve(true)
      else reject(cause)
    })
    probe.listen({ port, host, exclusive: true }, () => {
      probe.close(() => {
        resolve(false)
      })
    })
  })
}

export interface PreflightOptions {
  readonly shards?: number
  /** Injectable so the test does not depend on his services actually running. */
  readonly live?: readonly WatchedService[]
  readonly held?: (port: number) => Promise<boolean>
  /**
   * For the one case the arithmetic cannot produce: two shards sharing a port, which only a hand-set
   * `PORT` can cause. The test needs to build it to prove the refusal fires.
   */
  readonly shardsOverride?: readonly TestShard[]
}

export async function runPreflight(options: PreflightOptions = {}): Promise<PreflightReport> {
  const shardCount = options.shards ?? DEFAULT_SHARDS
  const live = options.live ?? LIVE_SERVICES
  const held = options.held ?? isHeld
  const shards = options.shardsOverride ?? testShards(shardCount)

  const lines: string[] = []
  let ok = true

  for (const service of live) {
    lines.push(
      (await held(service.port))
        ? `  ${String(service.port)}  ${service.name} is RUNNING — left running, untouched.`
        : `  ${String(service.port)}  ${service.name} is not running.`,
    )
  }

  /**
   * The runtime half of `test-ports.test.ts`' guard. That test proves the arithmetic can never produce
   * one of his ports; this proves it about the run actually starting, which is the claim that matters
   * if someone ever sets `PORT` by hand.
   */
  const his = new Set(live.map((service) => service.port))
  for (const shard of shards) {
    for (const [label, port] of [
      ['api', shard.api],
      ['web', shard.web],
    ] as const) {
      if (his.has(port)) {
        ok = false
        lines.push(
          `  REFUSING: shard ${String(shard.index)}'s ${label} port is ${String(port)}, which belongs to a live service.`,
        )
      }
    }
  }

  /**
   * **Two shards on one port is D-070 inside the suite.**
   *
   * The second server fails to bind, `concurrently` keeps its Vite alive, and that Vite's `/api` proxy
   * forwards to the *first* shard's server — so shard 2's specs run green against shard 1's journal,
   * deleting cards shard 1 is in the middle of asserting. `health.setup.ts` catches it per shard, which
   * is the net; this catches it before four servers have started, which is the difference between a
   * named refusal and a confusing red run.
   *
   * `test-ports.test.ts` proves the arithmetic cannot do this. This covers a `PORT` set by hand.
   */
  const everyPort = shards.flatMap((shard) => [shard.api, shard.web])
  if (new Set(everyPort).size !== everyPort.length) {
    ok = false
    lines.push(
      `  REFUSING: two shards were given the same port (${everyPort.join(',')}).` +
        ' Each shard needs its own, or one will be answered by another’s server.',
    )
  }

  const taken = await Promise.all(
    shards.flatMap((shard) => [
      held(shard.api).then((isTaken) => ({ shard, label: 'api', port: shard.api, isTaken })),
      held(shard.web).then((isTaken) => ({ shard, label: 'web', port: shard.web, isTaken })),
    ]),
  )

  for (const entry of taken.filter((candidate) => candidate.isTaken)) {
    ok = false
    lines.push(
      `  REFUSING: shard ${String(entry.shard.index)}'s ${entry.label} port ${String(entry.port)} is already in use.` +
        ' A test server left over from an earlier run is the usual cause. Stop that, not his journal server.',
    )
  }

  lines.push(
    `  this run: ${String(shardCount)} shard(s), api ${shards.map((shard) => String(shard.api)).join(',')},` +
      ` web ${shards.map((shard) => String(shard.web)).join(',')}`,
  )
  for (const shard of shards) lines.push(`  shard ${String(shard.index)} journal  ${shard.dataRoot}`)

  return { ok, lines }
}

export async function main(shards: number = DEFAULT_SHARDS): Promise<void> {
  const report = await runPreflight({ shards })

  console.log('preflight —')
  for (const line of report.lines) console.log(line)

  if (!report.ok) {
    console.error('\n  preflight refused this run. Nothing of his was touched.\n')
    process.exitCode = 1
  }
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const requested = process.argv.find((argument) => argument.startsWith('--shards='))?.split('=')[1]
  await main(requested === undefined ? DEFAULT_SHARDS : Number(requested))
}

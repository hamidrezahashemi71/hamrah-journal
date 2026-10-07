import net from 'node:net'
import type { AddressInfo } from 'node:net'
import { afterEach, describe, expect, it } from 'vitest'

import { isHeld, runPreflight, type WatchedService } from './preflight.ts'
import { testShard } from './test-ports.ts'

/**
 * **Red-proof #2 — the preflight runs beside his services and leaves them alone.**
 *
 * The live services are injected rather than probed for real, so this test says the same thing whether
 * or not the owner's journal server happens to be up while it runs. That matters: a test that only
 * passed on his desk would be no guard at all on anyone else's, and a test that *required* his server
 * to be down would be a reason to stop it — which is the exact behaviour being removed.
 */
const open: net.Server[] = []

afterEach(async () => {
  await Promise.all(
    open.splice(0).map(
      (server) =>
        new Promise<void>((resolve) => {
          server.close(() => {
            resolve()
          })
        }),
    ),
  )
})

async function holder(): Promise<{ server: net.Server; port: number }> {
  const server = net.createServer()
  open.push(server)
  const port = await new Promise<number>((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      resolve((server.address() as AddressInfo).port)
    })
  })
  return { server, port }
}

describe('isHeld', () => {
  it('is true for a held port and false for a free one', async () => {
    const { server, port } = await holder()
    expect(await isHeld(port)).toBe(true)

    await new Promise<void>((resolve) => {
      server.close(() => {
        resolve()
      })
    })
    expect(await isHeld(port)).toBe(false)
  })

  /** The whole point: asking does not disturb the answer. */
  it('leaves the holder listening', async () => {
    const { server, port } = await holder()

    await isHeld(port)
    await isHeld(port)

    expect(server.listening).toBe(true)
  })
})

/**
 * **No test here depends on a real shard port being free**, and that is a correction rather than a
 * preference. These cases first used the real `isHeld` against 8799/5173, and went red the moment the
 * machine had an e2e run of its own going — which is precisely the situation the preflight exists to
 * *report*, so a test that cannot survive it is testing the machine. `held` is injected where the
 * question is about reporting, and where a real socket is the point, `shardsOverride` puts the shard on
 * an ephemeral port instead. Same reasoning as injecting the live services: it must pass on any desk.
 */
describe('a live service of his', () => {
  it('is reported as running and left untouched, and the run still goes ahead', async () => {
    const { server, port } = await holder()
    const live: WatchedService[] = [{ name: 'the journal server', port }]

    const report = await runPreflight({ shards: 2, live, held: (probed) => Promise.resolve(probed === port) })

    expect(report.ok, report.lines.join('\n')).toBe(true)
    expect(report.lines.join('\n')).toContain('is RUNNING — left running, untouched')
    expect(server.listening, 'the preflight must not have stopped it').toBe(true)
  })

  it('is reported as not running when it is not, without that being a problem either', async () => {
    const report = await runPreflight({
      shards: 1,
      live: [{ name: 'the journal server', port: 8787 }],
      held: () => Promise.resolve(false),
    })

    expect(report.ok).toBe(true)
    expect(report.lines.join('\n')).toContain('is not running')
  })
})

describe('a port this run needs', () => {
  it('is a refusal when something already holds it', async () => {
    // A real listener, on a port the OS chose, standing where a leftover test server would stand.
    const { port } = await holder()
    const shard = { ...testShard(1, 1), api: port }

    const report = await runPreflight({ shards: 1, live: [], shardsOverride: [shard] })

    expect(report.ok).toBe(false)
    expect(report.lines.join('\n')).toContain(`shard 1's api port ${String(port)} is already in use`)
  })

  /**
   * And the advice it gives when that happens must not send anyone at his journal server, which is the
   * mistake the whole preflight exists to stop being made again (D-291).
   */
  it('says to stop the leftover test server, not his journal server', async () => {
    const { port } = await holder()
    const shard = { ...testShard(1, 1), web: port }

    const text = (await runPreflight({ shards: 1, live: [], shardsOverride: [shard] })).lines.join('\n')

    expect(text).toContain('Stop that, not his journal server')
    expect(text).not.toContain('-Stop')
    expect(text).not.toContain('install-startup')
  })
})

describe('a shard port that is one of his', () => {
  it('is refused outright, whatever is or is not listening', async () => {
    const shard = testShard(1, 4)

    const report = await runPreflight({
      shards: 4,
      live: [{ name: 'the journal server', port: shard.api }],
      // Nothing is listening anywhere, so the only reason to refuse is the collision itself.
      held: () => Promise.resolve(false),
    })

    expect(report.ok).toBe(false)
    expect(report.lines.join('\n')).toContain('belongs to a live service')
  })
})

/**
 * Two shards on one port is D-070 inside the suite: the second server cannot bind, its Vite stays up,
 * and its proxy answers from the first shard's journal. `health.setup.ts` catches it per shard — proven
 * by standing an impostor server on a shard's port — and this catches it before anything starts.
 */
describe('two shards given the same port', () => {
  it('is refused, before four servers are started', async () => {
    const report = await runPreflight({
      shards: 2,
      live: [],
      held: () => Promise.resolve(false),
      // A hand-set PORT is the only way to get here; the arithmetic cannot (test-ports.test.ts).
      shardsOverride: [testShard(1, 2), { ...testShard(2, 2), api: testShard(1, 2).api }],
    })

    expect(report.ok).toBe(false)
    expect(report.lines.join('\n')).toContain('two shards were given the same port')
  })
})

describe('the report', () => {
  it('names every shard’s journal, so a wrong one is visible before the run not after', async () => {
    const report = await runPreflight({ shards: 4, live: [], held: () => Promise.resolve(false) })
    const text = report.lines.join('\n')

    for (const index of [1, 2, 3, 4]) {
      expect(text).toContain(testShard(index, 4).dataRoot)
    }
    expect(text).not.toContain('\\data\\')
  })
})

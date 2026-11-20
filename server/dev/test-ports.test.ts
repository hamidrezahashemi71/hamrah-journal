import path from 'node:path'
import { describe, expect, it } from 'vitest'

import { e2eRootFrom, E2E_DATA_ROOT, MAX_SHARDS, ResetRefused } from '../db/e2e-root.ts'
import { DEFAULT_DATA_ROOT } from '../db/paths.ts'
import {
  CONNECTOR_PORT,
  DEFAULT_SHARDS,
  JOURNAL_SERVER_PORT,
  rawCorePorts,
  RELEASE_TEST_PORTS,
  shardEnv,
  simShardPorts,
  simWindowPorts,
  testShard,
  testShards,
} from './test-ports.ts'
import { SIM_JOURNAL_PORT, SIM_REPLAY_PORT } from '../sim/launch-config.ts'

/**
 * **The guard that makes "a test run cannot collide with his journal" a fact rather than a promise.**
 *
 * This is the structural half of the 2026-10-07 incident (D-291). The destructive remedy that killed
 * the journal server and the connector was chosen because someone believed a test run needed port
 * 8787. Nothing was going to stop that belief being held again except a test that fails the moment it
 * becomes true.
 *
 * So it sweeps **every shard at every shard count the module permits**, not just the default four. A
 * guard that only checked today's configuration would pass while `--shards=8` walked into his port.
 */
const EVERY_SHARD = Array.from({ length: MAX_SHARDS }, (_unused, offset) => offset + 1).flatMap((total) =>
  testShards(total),
)

describe('no test run can touch the owner’s live services', () => {
  it('sweeps every shard of every permitted shard count', () => {
    // If this is ever 0 the sweep below is vacuous and everything under it passes for free.
    expect(EVERY_SHARD.length).toBe((MAX_SHARDS * (MAX_SHARDS + 1)) / 2)
  })

  it('never allocates the journal server’s port', () => {
    for (const shard of EVERY_SHARD) {
      expect(shard.api, `shard ${String(shard.index)}/${String(shard.total)} API port`).not.toBe(JOURNAL_SERVER_PORT)
      expect(shard.web, `shard ${String(shard.index)}/${String(shard.total)} web port`).not.toBe(JOURNAL_SERVER_PORT)
    }
  })

  it('never allocates the connector’s port', () => {
    for (const shard of EVERY_SHARD) {
      expect(shard.api).not.toBe(CONNECTOR_PORT)
      expect(shard.web).not.toBe(CONNECTOR_PORT)
    }
  })

  /**
   * The journal is `data/`. A shard journal must be somewhere `e2eRootFrom` is willing to delete, and
   * `e2eRootFrom` is the function that refuses `data/` by name — so asking it is asking the authority
   * rather than re-deriving the answer here.
   */
  it('puts every shard journal somewhere the reset is allowed to empty', () => {
    for (const shard of EVERY_SHARD) {
      expect(e2eRootFrom({ HAMRAH_DATA_ROOT: shard.dataRoot })).toBe(shard.dataRoot)
      expect(shard.dataRoot.startsWith(E2E_DATA_ROOT)).toBe(true)
    }
  })

  it('refuses the real journal, and anything inside it', () => {
    for (const root of [DEFAULT_DATA_ROOT, path.join(DEFAULT_DATA_ROOT, 'media'), path.join(DEFAULT_DATA_ROOT, 'backups')]) {
      expect(() => e2eRootFrom({ HAMRAH_DATA_ROOT: root })).toThrow(ResetRefused)
    }
  })

  it('refuses an unset or blank data root rather than falling back to the journal', () => {
    expect(() => e2eRootFrom({})).toThrow(ResetRefused)
    expect(() => e2eRootFrom({ HAMRAH_DATA_ROOT: '' })).toThrow(ResetRefused)
    expect(() => e2eRootFrom({ HAMRAH_DATA_ROOT: '   ' })).toThrow(ResetRefused)
  })
})

/**
 * The shard-folder pattern is now load-bearing for "never `data/`", so it gets adversarial cases of its
 * own rather than being trusted because it looks strict. Each of these is a plausible typo or attack
 * that a prefix test — `root.startsWith(E2E_DATA_ROOT)` — would have accepted.
 */
describe('the SIM spec’s simulator, on every shard (SIM-1, D-739)', () => {
  const sims = EVERY_SHARD.map((shard) => ({ shard, sim: simShardPorts(shard) }))
  const taken = new Set([JOURNAL_SERVER_PORT, CONNECTOR_PORT, SIM_JOURNAL_PORT, SIM_REPLAY_PORT, ...EVERY_SHARD.flatMap((shard) => [shard.api, shard.web])])

  it('never takes his journal’s, his connector’s, pnpm sim’s or any shard’s own port', () => {
    for (const { sim } of sims) for (const port of [sim.api, sim.web, sim.replay]) expect(taken.has(port), String(port)).toBe(false)
  })

  it('keeps its three ranges apart, and each shard’s simulator its own', () => {
    const ports = testShards(MAX_SHARDS).flatMap((shard) => { const sim = simShardPorts(shard); return [sim.api, sim.web, sim.replay] })
    expect(new Set(ports).size).toBe(ports.length)
  })

  it('puts its journal inside the shard’s own, so the reset that empties the shard empties it', () => {
    for (const { shard, sim } of sims) expect(sim.dataRoot.startsWith(`${shard.dataRoot}${path.sep}`)).toBe(true)
  })
})

describe('the one-window spec’s simulator, on every shard (SIM-3c)', () => {
  const windows = EVERY_SHARD.map((shard) => ({ shard, sim: simWindowPorts(shard) }))
  const taken = new Set([
    JOURNAL_SERVER_PORT, CONNECTOR_PORT, SIM_JOURNAL_PORT, SIM_REPLAY_PORT,
    ...EVERY_SHARD.flatMap((shard) => { const sim = simShardPorts(shard); return [shard.api, shard.web, sim.api, sim.web, sim.replay] }),
  ])

  it('never takes his journal’s, his connector’s, pnpm sim’s, any shard’s or SIM-1’s spec’s port', () => {
    for (const { sim } of windows) for (const port of [sim.journal, sim.web, sim.replay]) expect(taken.has(port), String(port)).toBe(false)
  })

  it('keeps its three ranges apart, and each shard’s its own', () => {
    const ports = testShards(MAX_SHARDS).flatMap((shard) => { const sim = simWindowPorts(shard); return [sim.journal, sim.web, sim.replay] })
    expect(new Set(ports).size).toBe(ports.length)
  })

  it('leaves the scratch release’s two ports to it (DEPLOY-1) — above the dynamic range, and nobody else’s', () => {
    const everyOther = new Set([...taken, ...windows.flatMap(({ sim }) => [sim.journal, sim.web, sim.replay])])
    for (const port of Object.values(RELEASE_TEST_PORTS)) {
      expect(everyOther.has(port), String(port)).toBe(false)
      expect(port).toBeGreaterThan(15_000)
    }
    expect(new Set(Object.values(RELEASE_TEST_PORTS)).size).toBe(Object.values(RELEASE_TEST_PORTS).length)
  })

  it('puts its root under data-e2e/ beside the shard’s journal, never inside it', () => {
    for (const { shard, sim } of windows) {
      expect(sim.root.startsWith(`${E2E_DATA_ROOT}${path.sep}`)).toBe(true)
      expect(sim.root.startsWith(`${shard.dataRoot}${path.sep}`)).toBe(false)
      expect(sim.root.startsWith(`${DEFAULT_DATA_ROOT}${path.sep}`)).toBe(false)
    }
  })
})

describe('the raw-core spec’s journal, on every shard (MOD-0, D-1056)', () => {
  const raws = EVERY_SHARD.map((shard) => ({ shard, raw: rawCorePorts(shard) }))
  const taken = new Set([
    JOURNAL_SERVER_PORT, CONNECTOR_PORT, SIM_JOURNAL_PORT, SIM_REPLAY_PORT, ...Object.values(RELEASE_TEST_PORTS),
    ...EVERY_SHARD.flatMap((shard) => {
      const sim = simShardPorts(shard)
      const window = simWindowPorts(shard)
      return [shard.api, shard.web, sim.api, sim.web, sim.replay, window.journal, window.web, window.replay]
    }),
  ])

  it('never takes his journal’s, his connector’s, pnpm sim’s, any shard’s, either SIM spec’s or the release test’s port', () => {
    for (const { raw } of raws) for (const port of [raw.api, raw.web]) expect(taken.has(port), String(port)).toBe(false)
  })

  it('keeps its two ranges apart, and each shard’s its own', () => {
    const ports = testShards(MAX_SHARDS).flatMap((shard) => { const raw = rawCorePorts(shard); return [raw.api, raw.web] })
    expect(new Set(ports).size).toBe(ports.length)
  })

  it('puts its journal inside the shard’s own, so the reset that empties the shard empties it', () => {
    for (const { shard, raw } of raws) expect(raw.dataRoot.startsWith(`${shard.dataRoot}${path.sep}`)).toBe(true)
  })
})

describe('the shard-folder pattern refuses everything that is not a shard', () => {
  it.each([
    ['s0', 'zero is not a shard'],
    ['s00', 'a leading zero'],
    ['s01', 'a padded number'],
    ['s1x', 'a suffix'],
    ['xs1', 'a prefix'],
    ['S1', 'the wrong case'],
    ['s1.', 'a trailing dot, which Windows strips'],
    ['data', 'a folder named like his'],
    ['s1/s2', 'two levels down'],
    ['s1/../../data', 'traversal back out to the journal'],
    ['..', 'the parent'],
    // The cap, which an earlier version of this list did not probe and the code did not enforce.
    ['s9', 'a shard number above MAX_SHARDS — the likeliest typo at four shards'],
    [`s${String(MAX_SHARDS + 1)}`, 'one past the cap'],
    ['s99', 'the highest the pattern alone would have allowed'],
  ])('refuses data-e2e/%s — %s', (name) => {
    expect(() => e2eRootFrom({ HAMRAH_DATA_ROOT: path.join(E2E_DATA_ROOT, name) })).toThrow(ResetRefused)
  })

  it('accepts data-e2e itself, which is what a single-shard run uses', () => {
    expect(e2eRootFrom({ HAMRAH_DATA_ROOT: E2E_DATA_ROOT })).toBe(E2E_DATA_ROOT)
  })

  it('accepts every shard up to the cap, and nothing above it', () => {
    for (let shard = 1; shard <= MAX_SHARDS; shard += 1) {
      const root = path.join(E2E_DATA_ROOT, `s${String(shard)}`)
      expect(e2eRootFrom({ HAMRAH_DATA_ROOT: root }), `s${String(shard)} is within the cap`).toBe(root)
    }
    expect(() => e2eRootFrom({ HAMRAH_DATA_ROOT: path.join(E2E_DATA_ROOT, `s${String(MAX_SHARDS + 1)}`) })).toThrow(
      ResetRefused,
    )
  })
})

describe('shards do not share anything', () => {
  it('gives every shard of a run its own ports and its own journal', () => {
    const shards = testShards(MAX_SHARDS)

    expect(new Set(shards.map((shard) => shard.api)).size).toBe(MAX_SHARDS)
    expect(new Set(shards.map((shard) => shard.web)).size).toBe(MAX_SHARDS)
    expect(new Set(shards.map((shard) => shard.dataRoot)).size).toBe(MAX_SHARDS)
  })

  it('keeps the API and web ranges apart, so one shard’s proxy cannot reach another’s API', () => {
    const shards = testShards(MAX_SHARDS)
    const api = new Set(shards.map((shard) => shard.api))

    for (const shard of shards) expect(api.has(shard.web)).toBe(false)
  })

  it('hands the server the port names it already reads', () => {
    expect(shardEnv(testShard(2, 4))).toEqual({
      PORT: '8800',
      HAMRAH_WEB_PORT: '5174',
      HAMRAH_DATA_ROOT: path.join(E2E_DATA_ROOT, 's2'),
    })
  })
})

describe('shard numbering', () => {
  it('defaults to four shards', () => {
    expect(testShards()).toHaveLength(DEFAULT_SHARDS)
    expect(testShard(1).total).toBe(DEFAULT_SHARDS)
  })

  it('is 1-based, matching Playwright’s own --shard=i/N', () => {
    expect(testShard(1, 4).web).toBe(5173)
    expect(testShard(1, 4).api).toBe(8799)
  })

  it.each([
    [0, 4],
    [5, 4],
    [1.5, 4],
    [1, 0],
    [1, MAX_SHARDS + 1],
  ])('refuses shard %s of %s', (index, total) => {
    expect(() => testShard(index, total)).toThrow(RangeError)
  })
})

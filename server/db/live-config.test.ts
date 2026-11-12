import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { defaultDataRootOf, liveRootOverridden, LiveConfigRefused, readLiveConfig, servedElsewhere, servedJournalRoots, type LiveConfigIo } from './live-config.ts'

/**
 * **A checkout's journal: `live.json`, or its own `data/`** (DEPLOY-1, D-969). Pure — the file system is two functions
 * handed in, so every rule is a case here and no test writes a `live.json` anywhere.
 */
const LIVE = path.resolve('/x/hamrah-live')
const DEV = path.resolve('/x/hamrah-journal')
const HIS = path.resolve('/x/hamrah-journal/data')
/** His journal after item 00's move (D-973): the checkouts' sibling. */
const MOVED = path.resolve('/x/hamrah-data')

const ioWith = (text: string | null, journals: readonly string[] = [HIS]): LiveConfigIo => ({
  read: (file) => (file === path.join(LIVE, 'live.json') ? text : null),
  exists: (file) => journals.some((root) => file === path.join(root, 'hamrah.db')),
})

describe('a checkout with no live.json — the development tree, every test', () => {
  it('keeps its own data/, exactly as before', () => {
    expect(defaultDataRootOf(DEV, ioWith(null))).toEqual({ root: path.join(DEV, 'data'), source: 'checkout' })
    expect(readLiveConfig(DEV, ioWith(null))).toBeNull()
  })
})

describe('the live checkout', () => {
  it('serves the journal its live.json names, by absolute path', () => {
    const io = ioWith(JSON.stringify({ v: 1, data_root: HIS }))
    expect(defaultDataRootOf(LIVE, io)).toEqual({ root: HIS, source: 'live.json' })
  })

  it.each([
    ['not JSON', '{v:1', /is not JSON/],
    ['another shape', JSON.stringify({ v: 2, data_root: HIS }), /is not \{ "v": 1/],
    ['an extra key', JSON.stringify({ v: 1, data_root: HIS, port: 8787 }), /is not \{ "v": 1/],
    ['a relative folder', JSON.stringify({ v: 1, data_root: 'data' }), /names a relative folder/],
  ])('refuses %s, by the file’s name, rather than guessing', (_case, text, why) => {
    expect(() => defaultDataRootOf(LIVE, ioWith(text))).toThrow(LiveConfigRefused)
    expect(() => defaultDataRootOf(LIVE, ioWith(text))).toThrow(why)
  })

  it('a development tree never opens the journal its sibling hamrah-live serves — by data/ or HAMRAH_DATA_ROOT alike', () => {
    const files = new Map([[path.join(LIVE, 'live.json'), JSON.stringify({ v: 1, data_root: HIS })]])
    const io: LiveConfigIo = { read: (file) => files.get(file) ?? null, exists: () => true }
    expect(servedElsewhere(DEV, HIS, io)).toContain(`served   from ${LIVE} (its live.json)`)
    expect(servedElsewhere(DEV, HIS.toUpperCase(), io)).not.toBeNull()
    expect(servedElsewhere(DEV, path.resolve('/x/scratch'), io)).toBeNull()
  })

  it('a sibling live.json that cannot be read still keeps this tree off its own data/ — and off nothing else (m-b)', () => {
    const files = new Map([[path.join(LIVE, 'live.json'), '\uFEFF{ truncated']])
    const io: LiveConfigIo = { read: (file) => files.get(file) ?? null, exists: () => true }
    expect(servedElsewhere(DEV, HIS, io)).toContain('which cannot be read')
    expect(servedElsewhere(DEV, path.resolve('/x/scratch'), io)).toBeNull()
  })

  it('a sibling live.json that cannot be read keeps this tree off the sibling hamrah-data too — his journal after the move (m-b, D-973)', () => {
    const files = new Map([[path.join(LIVE, 'live.json'), '{ truncated']])
    const io: LiveConfigIo = { read: (file) => files.get(file) ?? null, exists: () => true }
    expect(servedElsewhere(DEV, MOVED, io)).toContain('which cannot be read')
    expect(servedJournalRoots(DEV, io)).toEqual([HIS, MOVED])
  })

  it('after the move: a development tree never opens hamrah-data, outside it, by HAMRAH_DATA_ROOT (D-973)', () => {
    const files = new Map([[path.join(LIVE, 'live.json'), JSON.stringify({ v: 1, data_root: MOVED })]])
    const io: LiveConfigIo = { read: (file) => files.get(file) ?? null, exists: () => true }
    expect(servedElsewhere(DEV, MOVED, io)).toContain(`journal  ${MOVED}`)
    expect(servedElsewhere(DEV, HIS, io), 'its own data/ is no longer his — a development journal').toBeNull()
    expect(servedJournalRoots(DEV, io)).toEqual([MOVED])
    expect(servedJournalRoots(LIVE, io), 'the live checkout is not guarded from its own journal').toEqual([])
  })

  it('reads a live.json Notepad saved with a byte-order mark', () => {
    const io = ioWith(`\uFEFF${JSON.stringify({ v: 1, data_root: HIS })}`)
    expect(defaultDataRootOf(LIVE, io)).toEqual({ root: HIS, source: 'live.json' })
  })

  it('the live checkout starts his journal only on live.json\'s folder — never one a leftover HAMRAH_DATA_ROOT picked (N1)', () => {
    const scratch = path.resolve('/x/scratch')
    expect(liveRootOverridden({ source: 'live.json', instance: 'WORK', dataRoot: scratch, liveRoot: HIS })).toContain('HAMRAH_DATA_ROOT is set')
    expect(liveRootOverridden({ source: 'live.json', instance: 'WORK', dataRoot: HIS, liveRoot: HIS })).toBeNull()
    expect(liveRootOverridden({ source: 'live.json', instance: 'SIM', dataRoot: scratch, liveRoot: HIS })).toBeNull()
    expect(liveRootOverridden({ source: 'checkout', instance: 'WORK', dataRoot: scratch, liveRoot: path.join(DEV, 'data') })).toBeNull()
  })

  it('the live checkout itself, and any tree before the cut-over, open it as always', () => {
    const live = new Map([[path.join(LIVE, 'live.json'), JSON.stringify({ v: 1, data_root: HIS })]])
    expect(servedElsewhere(LIVE, HIS, { read: (file) => live.get(file) ?? null, exists: () => true })).toBeNull()
    expect(servedElsewhere(DEV, HIS, ioWith(null))).toBeNull()
  })

  it('refuses a live.json naming any folder but hamrah-data while hamrah-data holds his journal — one put back from before the move (D-973, M1)', () => {
    const before = ioWith(JSON.stringify({ v: 1, data_root: HIS }), [HIS, MOVED]) // data/ made again by a pnpm dev, empty
    expect(() => defaultDataRootOf(LIVE, before)).toThrow(LiveConfigRefused)
    expect(() => defaultDataRootOf(LIVE, before)).toThrow(`but ${MOVED} holds his journal`)
    expect(defaultDataRootOf(LIVE, ioWith(JSON.stringify({ v: 1, data_root: MOVED }), [HIS, MOVED]))).toEqual({ root: MOVED, source: 'live.json' })
    expect(defaultDataRootOf(LIVE, ioWith(JSON.stringify({ v: 1, data_root: HIS }), [HIS])), 'before the move').toEqual({ root: HIS, source: 'live.json' })
  })

  it('refuses a folder holding no hamrah.db — a start would create an empty journal there', () => {
    const io = ioWith(JSON.stringify({ v: 1, data_root: path.resolve('/x/typo/data') }))
    expect(() => defaultDataRootOf(LIVE, io)).toThrow(/holds no hamrah\.db/)
  })
})

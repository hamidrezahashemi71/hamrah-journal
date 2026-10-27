import { describe, expect, it } from 'vitest'

import { SimPacksSchema, type SimPacks } from '../../../shared/sim/packs.ts'
import { addPackDay, packName, packsText, removePackDay } from './packsList.ts'

/** His file with a pack of his own between the built-in ones — kept, named and in its place after every press. */
const FILE: SimPacks = {
  v: 1,
  packs: [
    { id: 'trend', days: [] },
    { id: 'cpi-days', name: 'روزهای CPI', days: ['2026-09-10'] },
    { id: 'red', days: ['2026-10-14', '2026-10-21'] },
  ],
}
const NAMES = { trend: 'Trend days', range: 'Range days', news: 'News days', red: 'My red days' }

describe('a pack’s days, as a list', () => {
  it('adds a day in date order, once, and touches no other pack', () => {
    const added = addPackDay(FILE, 'red', '2026-10-19')
    expect(added.packs.map((pack) => pack.days)).toEqual([[], ['2026-09-10'], ['2026-10-14', '2026-10-19', '2026-10-21']])
    expect(addPackDay(added, 'red', '2026-10-19')).toEqual(added)
  })

  it('removes the day pressed, and only it', () => {
    expect(removePackDay(FILE, 'red', '2026-10-14').packs[2]).toEqual({ id: 'red', days: ['2026-10-21'] })
  })

  it('writes a file that reads back whole — his own pack, its name, the order — with nothing dropped', () => {
    const edited = removePackDay(addPackDay(FILE, 'cpi-days', '2026-08-13'), 'red', '2026-10-21')
    const read = SimPacksSchema.parse(JSON.parse(packsText(edited)))
    expect(read).toEqual(edited)
    expect(read.packs.map((pack) => pack.id)).toEqual(['trend', 'cpi-days', 'red'])
    expect(read.packs[1]).toEqual({ id: 'cpi-days', name: 'روزهای CPI', days: ['2026-08-13', '2026-09-10'] })
  })

  it('names a pack by his name, else the copy layer’s, else its id', () => {
    expect(FILE.packs.map((pack) => packName(pack, NAMES))).toEqual(['Trend days', 'روزهای CPI', 'My red days'])
    expect(packName({ id: 'mine', days: [] }, NAMES)).toBe('mine')
  })
})

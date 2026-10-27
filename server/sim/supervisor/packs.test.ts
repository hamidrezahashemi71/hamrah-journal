import { describe, expect, it } from 'vitest'

import { DEFAULT_SIM_PACKS, SimPacksSchema } from '../../../shared/sim/packs.ts'
import { randomOtherDay } from './days.ts'
import { parsePacks } from './packs-file.ts'

/** Scenario packs as data (SIM-3 item 3, D-755) and the random day (D-754): the pure parts. */
describe('his packs', () => {
  it('start as the brief names them: trend, range and news empty, his four red days', () => {
    expect(SimPacksSchema.parse(DEFAULT_SIM_PACKS)).toEqual(DEFAULT_SIM_PACKS)
    expect(DEFAULT_SIM_PACKS.packs.map((pack) => [pack.id, pack.days.length])).toEqual([['trend', 0], ['range', 0], ['news', 0], ['red', 4]])
    expect(DEFAULT_SIM_PACKS.packs.find((pack) => pack.id === 'red')?.days).toEqual(['2026-10-14', '2026-10-19', '2026-10-20', '2026-10-21'])
  })

  it('are saved only when the text is a valid list, and say where it is not', () => {
    expect(parsePacks('{"v":1,"packs":[{"id":"mine","name":"Mine","days":["2026-10-02"]}]}')).toMatchObject({ ok: true })
    const comma = parsePacks('{"v":1,"packs":[}')
    expect(comma).toMatchObject({ ok: false })
    expect(comma.ok ? '' : comma.error).toMatch(/^not JSON/)
    const day = parsePacks('{"v":1,"packs":[{"id":"mine","days":["2026-13-40"]}]}')
    expect(day.ok ? '' : day.error).toContain('packs.0.days.0')
    const twice = parsePacks('{"v":1,"packs":[{"id":"a","days":[]},{"id":"a","days":[]}]}')
    expect(twice.ok ? '' : twice.error).toContain('two packs share an id')
    expect(parsePacks('{"v":1,"packs":[],"extra":true}')).toMatchObject({ ok: false })
  })
})

describe('the random day', () => {
  const days = ['2025-03-12', '2025-03-13', '2025-03-14']

  it('is never the day just played, when the file holds another', () => {
    for (let index = 0; index < 2; index += 1) expect(randomOtherDay(days, '2025-03-13', () => index)).not.toBe('2025-03-13')
    expect(randomOtherDay(days, '2025-03-13', () => 0)).toBe('2025-03-12')
    expect(randomOtherDay(days, '2025-03-13', () => 1)).toBe('2025-03-14')
  })

  it('is the only day of a one-day file, and nothing of an empty one', () => {
    expect(randomOtherDay(['2025-03-12'], '2025-03-12', () => 0)).toBe('2025-03-12')
    expect(randomOtherDay([], null, () => 0)).toBeNull()
  })
})

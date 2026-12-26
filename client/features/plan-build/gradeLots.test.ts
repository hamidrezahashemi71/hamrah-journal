import { describe, expect, it } from 'vitest'

import { answerFor, askedNow, type Asked } from './gradeLots.ts'

const position = {
  symbol: 'XAUUSD', direction: 'LONG',
  draft: { entryScaled: 415_000, stopScaled: 414_500, targetScaled: 416_000, volumeLotsHundredths: 6 },
} as const

/** The form as asked, then as it stands when the read answers. Red-proof: the answer returned without asking what stands now. */
describe('the panel’s answer for a grade he pressed', () => {
  const asked = askedNow({ position, grade: 'A' })
  if (asked === null) throw new Error('a position with a symbol and a direction is one to ask about')
  const answered = async (stands: Asked | null): Promise<string | null> => {
    let now: Asked | null = asked
    const answer = answerFor(asked, Promise.resolve('sized'), () => now)
    now = stands // changed while the read was on its way
    return answer
  }

  it('counts while the form stands as it was asked', async () => {
    expect(await answered({ ...asked })).toBe('sized')
  })

  it('is dropped when a price, the size, the side, the symbol or the grade moved meanwhile, or the position went', async () => {
    const moved: readonly Partial<Asked>[] = [{ stopScaled: 414_000 }, { entryScaled: 415_100 }, { targetScaled: null }, { lots: 10 }, { direction: 'SHORT' }, { symbol: 'SPX500' }, { grade: 'B' }]
    for (const one of moved) expect(await answered({ ...asked, ...one }), JSON.stringify(one)).toBeNull()
    expect(await answered(null)).toBeNull()
  })

  it('asks nothing without a symbol or a direction', () => {
    expect(askedNow({ position: { ...position, symbol: null }, grade: 'A' })).toBeNull()
    expect(askedNow({ position: { ...position, direction: null }, grade: 'A' })).toBeNull()
  })
})

import { describe, expect, it } from 'vitest'

import { CARD_KIND_LIST } from './index.ts'
import { isMadeUnder, kindsMadeUnder } from './made-under.ts'

/** UX-12 item 7 (D-1115): only the two kinds he wrote, off the registry, and only kinds a form writes. */
describe('kindsMadeUnder', () => {
  it('is the #analysis and the #note, in display order', () => {
    expect(kindsMadeUnder().map((kind) => `#${kind.toLowerCase()}`)).toEqual(['#analysis', '#note'])
  })

  it('is the same answer asked of one kind, and never a kind no form writes', () => {
    expect(CARD_KIND_LIST.filter((definition) => isMadeUnder(definition.id)).map((definition) => definition.id)).toEqual(kindsMadeUnder())
    expect(CARD_KIND_LIST.filter((definition) => isMadeUnder(definition.id)).every((definition) => definition.entry === 'form')).toBe(true)
  })
})

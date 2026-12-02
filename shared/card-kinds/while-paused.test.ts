import { describe, expect, it } from 'vitest'

import { CARD_KIND_LIST } from './index.ts'
import { kindsRefusedWhilePaused, refusedWhilePaused } from './while-paused.ts'

/**
 * **What a pause shuts** (PAUSE-1, D-1119; ruled 2026-11-25 15:42: "a pause stops new risk, not the journal") — the #plan
 * alone, off the registry: C7's one exception to "never block a save" cannot be inherited by another kind by accident.
 */
describe('kindsRefusedWhilePaused', () => {
  it('is the #plan alone', () => {
    expect(kindsRefusedWhilePaused().map((kind) => `#${kind.toLowerCase()}`)).toEqual(['#plan'])
  })

  it('is the same answer asked of one kind; every other kind is written as ever', () => {
    expect(CARD_KIND_LIST.filter((definition) => refusedWhilePaused(definition.id)).map((definition) => definition.id)).toEqual(kindsRefusedWhilePaused())
    expect(CARD_KIND_LIST.filter((definition) => definition.whilePaused === 'written')).toHaveLength(CARD_KIND_LIST.length - 1)
  })
})

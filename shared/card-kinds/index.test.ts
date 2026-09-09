import { describe, expect, it } from 'vitest'

import { CARD_KIND_LIST, CARD_KINDS, CardKindIdSchema, getCardKind, isCardKindId } from './index.ts'
import { CARD_KIND_IDS } from './types.ts'

/**
 * These are the invariants that keep the registry a registry. If one of them breaks, the
 * knowledge it holds has started leaking back into the rest of the app (ARCHITECTURE.md §3).
 */
describe('the card-kind registry', () => {
  it('holds exactly the four kinds, in display order', () => {
    expect([...CARD_KIND_IDS]).toEqual(['ANALYSIS', 'TRADE', 'RESULT', 'NOTE'])
  })

  it('registers every id, and every definition knows its own id', () => {
    for (const id of CARD_KIND_IDS) {
      expect(CARD_KINDS[id].id).toBe(id)
    }
    expect(Object.keys(CARD_KINDS)).toHaveLength(CARD_KIND_IDS.length)
  })

  it('renders each hashtag as the lowercase of its id, and never repeats one', () => {
    const hashtags = CARD_KIND_LIST.map((kind) => kind.hashtag)
    expect(hashtags).toEqual(['#analysis', '#trade', '#result', '#note'])
    expect(new Set(hashtags).size).toBe(hashtags.length)
  })

  it('names a design token for its accent, never a colour value', () => {
    for (const kind of CARD_KIND_LIST) {
      expect(kind.accent).not.toMatch(/^#|rgb|hsl/)
      expect(kind.accent.length).toBeGreaterThan(0)
    }
  })

  it('lets exactly one kind move the balance, and that kind is RESULT', () => {
    const movers = CARD_KIND_LIST.filter((kind) => kind.affectsBalance).map((kind) => kind.id)
    expect(movers).toEqual(['RESULT'])
  })

  it('gives every kind a non-empty label', () => {
    for (const kind of CARD_KIND_LIST) {
      expect(kind.label.trim().length).toBeGreaterThan(0)
    }
  })

  it('lists the kinds in the same order as the ids', () => {
    expect(CARD_KIND_LIST.map((kind) => kind.id)).toEqual([...CARD_KIND_IDS])
  })
})

describe('getCardKind', () => {
  it('returns the definition for an id', () => {
    expect(getCardKind('RESULT').hashtag).toBe('#result')
  })
})

describe('isCardKindId', () => {
  it.each([...CARD_KIND_IDS])('accepts %s', (id) => {
    expect(isCardKindId(id)).toBe(true)
  })

  it.each(['REVIEW', 'analysis', '', null, undefined, 42])('rejects %p', (value) => {
    expect(isCardKindId(value)).toBe(false)
  })
})

describe('CardKindIdSchema', () => {
  it('is derived from the registry, so the Zod enum cannot drift from it', () => {
    expect(CardKindIdSchema.options).toEqual([...CARD_KIND_IDS])
  })

  it('rejects a kind that is not registered', () => {
    expect(CardKindIdSchema.safeParse('REVIEW').success).toBe(false)
  })
})

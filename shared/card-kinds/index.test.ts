import { describe, expect, it } from 'vitest'

import { CARD_KIND_LIST, CARD_KINDS, CardKindIdSchema, getCardKind, isCardKindId } from './index.ts'
import { CARD_KIND_IDS } from './types.ts'

/**
 * These are the invariants that keep the registry a registry. If one of them breaks, the
 * knowledge it holds has started leaking back into the rest of the app (ARCHITECTURE.md §3).
 */
describe('the card-kind registry', () => {
  /** The order is Part 2 §9's lifecycle, with the catch-all last. See the note in `types.ts`. */
  it('holds exactly the five kinds, in display order', () => {
    expect([...CARD_KIND_IDS]).toEqual(['ANALYSIS', 'PLAN', 'TRADE', 'RESULT', 'NOTE'])
  })

  it('registers every id, and every definition knows its own id', () => {
    for (const id of CARD_KIND_IDS) {
      expect(CARD_KINDS[id].id).toBe(id)
    }
    expect(Object.keys(CARD_KINDS)).toHaveLength(CARD_KIND_IDS.length)
  })

  it('renders each hashtag as the lowercase of its id, and never repeats one', () => {
    const hashtags = CARD_KIND_LIST.map((kind) => kind.hashtag)
    expect(hashtags).toEqual(['#analysis', '#plan', '#trade', '#result', '#note'])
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

  /**
   * **`affectsBalance: true` is a promise about columns, and this is what holds it.**
   *
   * Day 9 made the balance query read this flag instead of naming RESULT, which is the right
   * shape — and it opened a gap the old hardcoded query could not have. The arithmetic in
   * `server/domain/balance.ts` sums `profit_minor ?? 0` and `loss_minor ?? 0`. A fifth kind that
   * set `affectsBalance: true` but did not declare both money columns in its payload schema would
   * be *selected* by the query, be forced NULL by the DDL's kind-conditional CHECK, and then move
   * the balance by exactly zero — no error, no failing test, just a number quietly missing money.
   *
   * That is the worst failure this codebase can have (SPEC.md §4, CLAUDE.md priority 2), so the
   * flag is not allowed to mean less than it says.
   */
  it('makes every balance-affecting kind declare both money columns', () => {
    for (const kind of CARD_KIND_LIST.filter((candidate) => candidate.affectsBalance)) {
      expect(Object.hasOwn(kind.schema.shape, 'profit_minor'), `${kind.id} declares no profit_minor`).toBe(true)
      expect(Object.hasOwn(kind.schema.shape, 'loss_minor'), `${kind.id} declares no loss_minor`).toBe(true)
    }
  })

  /**
   * And the converse, which is the cheaper half of the same defect: a kind carrying money columns
   * that does NOT move the balance would have its profits and losses stored, displayed, and
   * silently excluded from the figure they belong to.
   */
  it('does not let a kind carry money columns without affecting the balance', () => {
    for (const kind of CARD_KIND_LIST.filter((candidate) => !candidate.affectsBalance)) {
      expect(Object.hasOwn(kind.schema.shape, 'profit_minor'), `${kind.id} carries money it never moves`).toBe(false)
      expect(Object.hasOwn(kind.schema.shape, 'loss_minor'), `${kind.id} carries money it never moves`).toBe(false)
    }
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

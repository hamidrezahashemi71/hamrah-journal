import { describe, expect, it } from 'vitest'

import {
  CARD_KIND_LIST,
  CARD_KINDS,
  CardKindIdSchema,
  getCardKind,
  isCardKindId,
  kindFilledFrom,
  kindRecordedFrom,
} from './index.ts'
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

  it('lets exactly one kind be recorded from another: a TRADE, from a PLAN', () => {
    const links = CARD_KIND_LIST.filter((kind) => kind.linkedFrom !== null).map((kind) => [kind.id, kind.linkedFrom])
    expect(links).toEqual([['TRADE', 'PLAN']])
  })

  /**
   * **`linkedFrom` is a promise about a column**, exactly as `affectsBalance` is a promise about two
   * (D-063). A kind that named a source but did not declare `from_plan_card_id` would have its link
   * forced NULL by `CardSchema` and the DDL — the button would appear to work and record nothing. The
   * converse is a kind carrying a link nothing is allowed to check.
   */
  it('makes a kind declare from_plan_card_id exactly when it names a kind it is linked from', () => {
    for (const kind of CARD_KIND_LIST) {
      expect(
        Object.hasOwn(kind.schema.shape, 'from_plan_card_id'),
        `${kind.id}: linkedFrom is ${String(kind.linkedFrom)}`,
      ).toBe(kind.linkedFrom !== null)
    }
  })

  /**
   * **One level, and a restore depends on it.** The self-referencing foreign key is checked on every
   * insert, and `restoreNewestBackup` inserts every card with no link before every card with one. That
   * order is sufficient only if a card that is *linked to* never itself *links* — otherwise a chain
   * would need a real topological sort, and a two-pass restore would refuse a valid backup.
   */
  it('never lets a kind that is linked from carry a link of its own', () => {
    const sources = new Set(CARD_KIND_LIST.map((kind) => kind.linkedFrom).filter((id) => id !== null))
    for (const id of sources) {
      expect(CARD_KINDS[id].linkedFrom, `${id} is linked from and also links`).toBeNull()
    }
  })

  /**
   * **`filledFromTerminal` is a promise about a column too** (day 18) — the same shape as `linkedFrom`
   * above, and for the same failure. A kind that said it could be filled from a terminal row but did
   * not declare `mt5_ticket` would have the ticket forced NULL by `CardSchema`: the fill would appear
   * to work and would record no ticket, so the double-fill index would never see it, the same order
   * could be filled again, and the `#trade` that should find its plan later never would. The converse
   * is a kind carrying a ticket that nothing can ever put there.
   */
  it('makes a kind declare mt5_ticket exactly when it can be filled from a terminal row', () => {
    for (const kind of CARD_KIND_LIST) {
      expect(
        Object.hasOwn(kind.schema.shape, 'mt5_ticket'),
        `${kind.id}: filledFromTerminal is [${kind.filledFromTerminal.join(', ')}]`,
      ).toBe(kind.filledFromTerminal.length > 0)
    }
  })

  /**
   * **A namespace belongs to at most one kind**, or `kindFilledFrom` would have to choose and would be
   * choosing silently. `#plan` claims `ORDER` and `POSITION`; `#trade` claims `DEAL` since day 21. This
   * is what stops the `#result` fill (day 23) claiming `DEAL` as well — it fills from the **closing**
   * deal, which is the same namespace, so the two cannot be told apart by a prefix. Whatever that
   * session does, it does not do it by adding `DEAL` here.
   */
  it('lets no two kinds claim the same terminal namespace', () => {
    const claimed = CARD_KIND_LIST.flatMap((kind) => kind.filledFromTerminal)
    expect(claimed).toEqual([...new Set(claimed)])
  })

  /** Read backwards, the finder answers with the kind — and with null for a namespace nothing takes. */
  it('finds the kind a terminal row of each namespace opens', () => {
    expect(kindFilledFrom('ORDER')?.id).toBe('PLAN')
    expect(kindFilledFrom('POSITION')?.id).toBe('PLAN')
    // Day 21: an opening deal opens a `#trade`. A plan never will (MT5 §11).
    expect(kindFilledFrom('DEAL')?.id).toBe('TRADE')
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

describe('kindRecordedFrom', () => {
  it('answers TRADE for a PLAN, which is what the button opens', () => {
    expect(kindRecordedFrom('PLAN')?.id).toBe('TRADE')
  })

  it('answers null for every kind nothing is recorded from', () => {
    for (const id of ['ANALYSIS', 'TRADE', 'RESULT', 'NOTE'] as const) {
      expect(kindRecordedFrom(id), id).toBeNull()
    }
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

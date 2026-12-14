import { describe, expect, it } from 'vitest'
import type { ZodType } from 'zod'

import {
  CARD_KIND_LIST,
  CARD_KINDS,
  CardKindIdSchema,
  getCardKind,
  isCardKindId,
  kindAnnotating,
  kindFilledFrom,
  kindLinkDepth,
  kindRecordedFrom,
  kindSettledBy,
  linkTargetsOf,
  movesInDay,
  WRITABLE_KIND_LIST,
} from './index.ts'
import { AUTHORSHIP_COLUMNS } from '../schemas/card-authorship.ts'
import { copyPayloadOf, isCopyable } from './copy.ts'
import { CARD_KIND_IDS, type CardKindId } from './types.ts'

/**
 * These are the invariants that keep the registry a registry. If one of them breaks, the
 * knowledge it holds has started leaking back into the rest of the app (ARCHITECTURE.md §3).
 */
describe('the card-kind registry', () => {
  /** The order is Part 2 §9's lifecycle, with the catch-all last. See the note in `types.ts`. */
  /** The sixth (23B-4) and the seventh (LIVE-1) are registered last, so no digit of the five he writes moved. */
  /** NOTE-1B (D-975): a reference id says its kind by one letter; two kinds sharing one would make a ref ambiguous. */
  it('gives every kind its own reference letter — one Latin capital, as 0067\'s CHECK accepts', () => {
    const letters = CARD_KIND_LIST.map((kind) => kind.refLetter)
    expect(new Set(letters).size).toBe(letters.length)
    for (const letter of letters) expect(letter).toMatch(/^[A-Z]$/)
  })

  /** Frozen (review M4): 0067's backfill reads them from the registry, so a letter changed later would give a journal
   *  migrated late other refs than one migrated now. A new kind takes a new letter; these never move. */
  it('keeps every existing kind\'s reference letter as 0067 first gave it', () => {
    expect(Object.fromEntries(CARD_KIND_LIST.map((kind) => [kind.id, kind.refLetter]))).toEqual({ ANALYSIS: 'A', PLAN: 'P', TRADE: 'T', RESULT: 'R', NOTE: 'N', BALANCE: 'B', LIVE: 'L' })
  })

  it('holds exactly the seven kinds, in display order', () => {
    expect([...CARD_KIND_IDS]).toEqual(['ANALYSIS', 'PLAN', 'TRADE', 'RESULT', 'NOTE', 'BALANCE', 'LIVE'])
  })

  /** A #live is made by the journal from his edit (LIVE-1): like the #balance, it has no picker and no digit. */
  it('lets exactly one kind be made by the journal, and none of the two be written from the picker', () => {
    expect(CARD_KIND_LIST.filter((kind) => kind.entry === 'automatic').map((kind) => kind.id)).toEqual(['LIVE'])
  })

  /** Only `#balance` is written by a sync alone; every kind he writes has a form (23B-4). */
  it('lets exactly one kind be written by a sync only', () => {
    expect(CARD_KIND_LIST.filter((kind) => kind.entry === 'sync-only').map((kind) => kind.id)).toEqual(['BALANCE'])
    expect(WRITABLE_KIND_LIST.map((kind) => kind.id)).toEqual(['ANALYSIS', 'PLAN', 'TRADE', 'RESULT', 'NOTE'])
  })

  it('registers every id, and every definition knows its own id', () => {
    for (const id of CARD_KIND_IDS) {
      expect(CARD_KINDS[id].id).toBe(id)
    }
    expect(Object.keys(CARD_KINDS)).toHaveLength(CARD_KIND_IDS.length)
  })

  it('renders each hashtag as the lowercase of its id, and never repeats one', () => {
    const hashtags = CARD_KIND_LIST.map((kind) => kind.hashtag)
    expect(hashtags).toEqual(['#analysis', '#plan', '#trade', '#result', '#note', '#balance', '#live'])
    expect(new Set(hashtags).size).toBe(hashtags.length)
  })

  it('names a design token for its accent, never a colour value', () => {
    for (const kind of CARD_KIND_LIST) {
      expect(kind.accent).not.toMatch(/^#|rgb|hsl/)
      expect(kind.accent.length).toBeGreaterThan(0)
    }
  })

  /**
   * R-b (D-312, 23B-1c): a `#result` counts its net, a `#trade` its own commission and swap; and since 23B-4 a
   * `#balance` its signed amount. Nothing else moves it.
   */
  it('lets exactly three kinds move the balance: a RESULT by its net, a TRADE by its own costs, a BALANCE by its amount', () => {
    const terms = CARD_KIND_LIST.filter((kind) => kind.balanceTerms.length > 0).map((kind) => [
      kind.id,
      kind.balanceTerms.map((term) => `${term.sign > 0 ? '+' : '-'}${term.column}`),
    ])
    expect(terms).toEqual([
      ['TRADE', ['+commission_minor', '+swap_minor']],
      ['RESULT', ['+profit_minor', '-loss_minor']],
      ['BALANCE', ['+amount_minor']],
    ])
  })

  /**
   * **P/L is a part of what moves the balance, never more** (D-340, 23B-3). Every P/L term is one of its kind's balance
   * terms, sign and NULL rule included — so P/L can only leave something out (a deposit, 23B-4), never add money the
   * balance does not hold. Which is also why the column, NULL and double-count checks below need not be repeated.
   */
  it('makes every P/L term one of its kind’s balance terms, exactly', () => {
    for (const kind of CARD_KIND_LIST) {
      for (const term of kind.pnlTerms) {
        expect(kind.balanceTerms, `${kind.id} counts ${term.column} in P/L`).toContainEqual(term)
      }
    }
  })

  /**
   * **They are equal for every kind but one** — a result's net and a trade's costs are both trading. They part only with
   * a kind that moves the balance and is not P/L: the `#balance` kind (23B-4), which must then be the one exception
   * this test names, and nothing else.
   */
  it('prices every kind’s P/L as its balance — except the balance operation, whose P/L is nothing (D-340)', () => {
    for (const kind of CARD_KIND_LIST.filter((one) => one.id !== 'BALANCE')) {
      expect(kind.pnlTerms, kind.id).toEqual(kind.balanceTerms)
    }
    expect(CARD_KINDS.BALANCE.pnlTerms).toEqual([])
    expect(CARD_KINDS.BALANCE.balanceTerms).not.toEqual([])
  })

  /**
   * **A balance term is a promise about a column, and this is what holds it** (D-063, restated for terms).
   *
   * A term naming a column its kind does not declare would read a value `CardSchema` and the DDL force to NULL:
   * a `refuse` term would throw on every read, a `not-recorded` one would move the balance by nothing — no
   * error, no failing test, a number quietly missing money. That is the worst failure this codebase can have
   * (SPEC.md §4, CLAUDE.md priority 2).
   */
  it('makes every balance term name a column its kind declares', () => {
    for (const kind of CARD_KIND_LIST) {
      for (const term of kind.balanceTerms) {
        expect(Object.hasOwn(kind.schema.shape, term.column), `${kind.id} counts ${term.column} it does not declare`).toBe(true)
      }
    }
  })

  /**
   * **`refuse` exactly where the column cannot be null.** A `refuse` term over a nullable column would throw on an
   * ordinary card; a `not-recorded` term over a required column would hide a state the schema forbids.
   */
  it('lets a term refuse a null exactly when its kind requires the column', () => {
    for (const kind of CARD_KIND_LIST) {
      for (const term of kind.balanceTerms) {
        const field = kind.schema.shape[term.column] as ZodType | undefined
        const nullable = field?.safeParse(null).success
        expect(nullable, `${kind.id}.${term.column} is ${term.whenAbsent}`).toBe(term.whenAbsent === 'not-recorded')
      }
    }
  })

  /**
   * The converse, which is the cheaper half of the same defect: a kind carrying a profit or a loss that does not
   * count it would have its money stored, displayed, and silently excluded from the figure it belongs to.
   */
  it('counts profit and loss on every kind that carries them', () => {
    for (const kind of CARD_KIND_LIST) {
      const counted = kind.balanceTerms.map((term) => term.column)
      for (const column of ['profit_minor', 'loss_minor'] as const) {
        expect(counted.includes(column), `${kind.id} and ${column}`).toBe(Object.hasOwn(kind.schema.shape, column))
      }
    }
  })

  /**
   * **A net is never counted beside its own costs.** A `#result`'s profit and loss are MetaTrader's net, which
   * already took its exit deal's commission and swap off (D-223) — counting those too would charge them twice.
   * They are stored beside the net (0014), and must stay out of the terms.
   */
  it('never counts the costs of a kind that counts a net', () => {
    for (const kind of CARD_KIND_LIST) {
      const counted = kind.balanceTerms.map((term) => term.column)
      if (!counted.includes('profit_minor')) continue
      expect(counted, kind.id).not.toContain('commission_minor')
      expect(counted, kind.id).not.toContain('swap_minor')
    }
  })

  it('lets exactly one kind be recorded from another: a TRADE, from a PLAN', () => {
    const links = CARD_KIND_LIST.filter((kind) => kind.linkedFrom !== null).map((kind) => [kind.id, kind.linkedFrom])
    expect(links).toEqual([['TRADE', 'PLAN']])
  })

  /**
   * **`linkedFrom` is a promise about a column**, exactly as a balance term is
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
   * **`settles` is a promise about a column since 0014** (23B-1c), as `linkedFrom` is about its own: a kind that
   * named what it settles without declaring `settles_card_id` would have the link forced NULL; the converse is
   * a link nothing checks.
   */
  it('makes a kind declare settles_card_id exactly when it names a kind it settles', () => {
    for (const kind of CARD_KIND_LIST) {
      expect(Object.hasOwn(kind.schema.shape, 'settles_card_id'), `${kind.id}: settles is ${String(kind.settles)}`).toBe(
        kind.settles !== null,
      )
    }
  })

  /**
   * **The links form no cycle, and a restore depends on it.** Both link columns are foreign keys to `cards`
   * itself, checked on every insert, and `restoreNewestBackup` inserts cards in `kindLinkDepth` order. That is
   * exact only if every link points at a kind strictly shallower than its own — which is what a finite depth
   * means. Until 0014 this was the stronger "a kind linked to never links"; a plan → trade → result chain
   * ended that, and restore's order changed with it.
   */
  it('lets every link point at a strictly shallower kind', () => {
    for (const kind of CARD_KIND_LIST) {
      // All four link columns, read through the one function the depth itself is computed from (0030, 0057).
      expect(linkTargetsOf(kind.id), kind.id).toEqual([kind.linkedFrom, kind.settles, kind.drawnFrom, kind.liveOf].filter((target) => target !== null))
      for (const target of linkTargetsOf(kind.id)) {
        expect(kindLinkDepth(target), `${kind.id} → ${target}`).toBeLessThan(kindLinkDepth(kind.id))
      }
    }
  })

  /**
   * **No kind can reach itself by following links** — said directly, not only through the depth (PLAN-1, 0030, when a
   * plan that is linked *from* began to link). A cycle would make `kindLinkDepth` recurse for ever rather than fail a
   * comparison, so this walks the graph with its own visited set and would name the kind.
   *
   * Red-proofs for 0030's link, each against this file alone, each red: `drawnFrom` left out of `linkTargetsOf`; a plan
   * no longer drawn from an analysis; an analysis drawn from a plan — the cycle, which this case named.
   */
  it('lets no kind reach itself through the three link columns', () => {
    const reaches = (from: CardKindId, seen: readonly CardKindId[]): CardKindId[] =>
      linkTargetsOf(from).flatMap((target) => (seen.includes(target) ? [target] : [target, ...reaches(target, [...seen, target])]))
    for (const id of CARD_KIND_IDS) {
      expect(reaches(id, [id]), `${id} links back to itself`).not.toContain(id)
    }
  })

  /** An analysis, the plan drawn from it, the trade recorded from that plan, the result settling that trade (0030). */
  it('places an analysis, its plan, the plan’s trade and the result settling it at depths 0, 1, 2 and 3', () => {
    expect([kindLinkDepth('ANALYSIS'), kindLinkDepth('PLAN'), kindLinkDepth('TRADE'), kindLinkDepth('RESULT')]).toEqual([0, 1, 2, 3])
    // A #live is a moment of a trade (0057): one deeper, so a restore puts its trade back first.
    expect(kindLinkDepth('LIVE')).toBe(3)
    expect([kindLinkDepth('NOTE'), kindLinkDepth('BALANCE')]).toEqual([0, 0])
    expect(kindSettledBy('TRADE')?.id).toBe('RESULT')
    expect(kindSettledBy('PLAN')).toBeNull()
  })

  /**
   * **`liveOf` is a promise about a column**, as the other three are about theirs (0057): a kind that named the trade it
   * annotates without declaring `live_of_card_id` would have the link forced NULL; and only the #trade is annotated, by
   * the kind whose `liveOf` names it (owner's ruling 2026-11-02 14:35: #plan never has one).
   */
  it('makes exactly a #live a moment of a #trade, declaring live_of_card_id exactly then — and annotates the #trade alone', () => {
    expect(CARD_KIND_LIST.filter((kind) => kind.liveOf !== null).map((kind) => [kind.id, kind.liveOf])).toEqual([['LIVE', 'TRADE']])
    for (const kind of CARD_KIND_LIST) {
      expect(Object.hasOwn(kind.schema.shape, 'live_of_card_id'), `${kind.id}: liveOf is ${String(kind.liveOf)}`).toBe(kind.liveOf !== null)
    }
    expect(CARD_KIND_LIST.filter((kind) => kind.annotated !== 'none').map((kind) => kind.id)).toEqual(['TRADE'])
    expect(kindAnnotating('TRADE')?.id).toBe('LIVE')
    expect(kindAnnotating('PLAN')).toBeNull()
  })

  /**
   * **Holden's five questions are the #trade's alone** (SMB7-B, the owner's ruling 5b): asked after it opens, deliberately
   * never on a #plan, and a #live — the trade's own moment — inherits nothing.
   */
  it('asks the five context questions of an open #trade and of no other kind', () => {
    expect(CARD_KIND_LIST.filter((kind) => kind.contextAsk !== 'none').map((kind) => [kind.id, kind.contextAsk])).toEqual([['TRADE', 'after-open']])
  })

  it('lets exactly one kind be drawn from another: a PLAN, from an ANALYSIS', () => {
    const links = CARD_KIND_LIST.filter((kind) => kind.drawnFrom !== null).map((kind) => [kind.id, kind.drawnFrom])
    expect(links).toEqual([['PLAN', 'ANALYSIS']])
  })

  /** **`drawnFrom` is a promise about a column**, as `linkedFrom` and `settles` are about theirs (0030). */
  it('makes a kind declare analysis_card_id exactly when it names a kind it is drawn from', () => {
    for (const kind of CARD_KIND_LIST) {
      expect(Object.hasOwn(kind.schema.shape, 'analysis_card_id'), `${kind.id}: drawnFrom is ${String(kind.drawnFrom)}`).toBe(
        kind.drawnFrom !== null,
      )
    }
  })

  /** The group and its label go with the kind that can be an alternative: the one a card is recorded from (0030). */
  it('gives the either/or group to exactly the kinds a card is recorded from', () => {
    for (const kind of CARD_KIND_LIST) {
      for (const column of ['scenario_group_id', 'scenario_label']) {
        expect(Object.hasOwn(kind.schema.shape, column), `${kind.id}.${column}`).toBe(kindRecordedFrom(kind.id) !== null)
      }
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
        `${kind.id}: filledFromTerminal is ${JSON.stringify(kind.filledFromTerminal)}`,
      ).toBe(kind.filledFromTerminal.length > 0)
    }
  })

  /**
   * **A (namespace, side) pair belongs to at most one kind**, or `kindFilledFrom` would have to choose and
   * would be choosing silently. Until 23B-1c this said "a namespace", and its note said the `#result` fill must
   * not claim `DEAL` by adding it here, because a prefix cannot tell an opening deal from a closing one. The
   * side is what tells them apart: `#trade` claims `DEAL` opening, `#result` `DEAL` closing.
   */
  it('lets no two kinds claim the same terminal namespace on the same side', () => {
    const claimed = CARD_KIND_LIST.flatMap((kind) => kind.filledFromTerminal).map((source) => `${source.namespace}/${source.side}`)
    expect(claimed).toEqual([...new Set(claimed)])
  })

  /** Read backwards, the finder answers with the kind — and with null for a pair nothing takes. */
  it('finds the kind a terminal row of each namespace and side opens', () => {
    expect(kindFilledFrom('ORDER', 'opening')?.id).toBe('PLAN')
    expect(kindFilledFrom('POSITION', 'opening')?.id).toBe('PLAN')
    // Day 21: an opening deal opens a `#trade`. A plan never will (MT5 §11).
    expect(kindFilledFrom('DEAL', 'opening')?.id).toBe('TRADE')
    // 23B-1c: a closing deal is a `#result`'s.
    expect(kindFilledFrom('DEAL', 'closing')?.id).toBe('RESULT')
    expect(kindFilledFrom('ORDER', 'closing')).toBeNull()
  })

  /**
   * **`copy: 'whole'` is a promise that a second card holds nothing a second card must not** (UX-4, D-469): no money
   * in the balance or in P/L, no link in either direction, no MetaTrader ticket, and a kind he writes himself. A kind
   * that broke one of these and stayed copyable would let a paste move the balance, or put one execution on two cards.
   *
   * Red first, against this file alone: `copy: 'whole'` on TRADE, then on RESULT, then on PLAN — each went red here.
   */
  it('lets a kind be copied only when a second card of it can hold no money, link or ticket', () => {
    for (const kind of CARD_KIND_LIST.filter((one) => isCopyable(one.id))) {
      expect(kind.entry, kind.id).toBe('form')
      expect(kind.balanceTerms, kind.id).toEqual([])
      expect(kind.pnlTerms, kind.id).toEqual([])
      expect(kind.linkedFrom, kind.id).toBeNull()
      expect(kind.settles, kind.id).toBeNull()
      // It may be pointed AT — a plan is drawn from an analysis (0030) — and a copy of it is simply another analysis.
      expect(kind.drawnFrom, kind.id).toBeNull()
      expect(kindRecordedFrom(kind.id), kind.id).toBeNull()
      expect(kindSettledBy(kind.id), kind.id).toBeNull()
      expect(kind.filledFromTerminal, kind.id).toEqual([])
      for (const column of ['mt5_ticket', 'from_plan_card_id', 'settles_card_id', 'balance_at_plan_minor']) {
        expect(Object.hasOwn(kind.schema.shape, column), `${kind.id} declares ${column}`).toBe(false)
      }
    }
  })

  it('lets exactly two kinds be copied: an ANALYSIS and a NOTE', () => {
    expect(CARD_KIND_LIST.filter((kind) => isCopyable(kind.id)).map((kind) => kind.id)).toEqual(['ANALYSIS', 'NOTE'])
  })

  /**
   * A copy carries the kind's own payload and never where the source was itself copied from — the paste writes that
   * afresh, so a copy of a copy names the card it was copied from.
   */
  it('carries a copyable kind’s own columns, and never the two that say where a card came from', () => {
    for (const kind of CARD_KIND_LIST.filter((one) => isCopyable(one.id))) {
      const carried = Object.keys(copyPayloadOf({ kind: kind.id }))
      expect(carried, kind.id).toEqual(expect.arrayContaining(['body', 'author', 'author_source_id']))
      expect(carried, kind.id).not.toContain('copied_from_account')
      expect(carried, kind.id).not.toContain('copied_from_day')
    }
  })

  /** The author and the origin are a copyable kind's: a kind that cannot be copied declares none of the four. */
  it('gives the author and the copy origin to exactly the kinds that can be copied', () => {
    for (const kind of CARD_KIND_LIST) {
      for (const column of AUTHORSHIP_COLUMNS) {
        expect(Object.hasOwn(kind.schema.shape, column), `${kind.id}.${column}`).toBe(isCopyable(kind.id))
      }
    }
  })

  // FEED-MOVE-1 (D-1179): what MetaTrader wrote stands at its own time. The table's CHECK names the same three, held equal by migrate-feed-move.integration.test.ts.
  it('lets exactly what he writes be moved in its day: an ANALYSIS, a PLAN and a NOTE', () => {
    expect(CARD_KIND_IDS.filter(movesInDay).toSorted()).toEqual(['ANALYSIS', 'NOTE', 'PLAN'])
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

import { describe, expect, it } from 'vitest'

import { CardSchema, type Card } from '../../../../../shared/schemas/card.ts'
import type { ScenarioMember } from '../../../../../shared/schemas/scenario.ts'
import { alternativeChoices, alternativeToSend, choiceName, extraColumns, extrasDraft, extrasFromDraft, openingExtras, playMissing } from './planExtras.ts'

/**
 * **A plan's setup, scenario and analysis, as its form holds them** (PLAN-1).
 *
 * Red-proofs, each a mutation of `planExtras.ts` run against this file alone, each red: a name of only spaces saved as
 * a name; the suggested alternative offered on an EDIT; a seed's setup not opened with; the scenario route told on an
 * edit that changed nothing; not told when he cleared the box; a plan offered as its own alternative; a sibling no
 * longer open dropped from the choices.
 */
const G = '5c3e0000-0000-4000-8000-000000000001'
let sequence = 0
function plan(more: Partial<Card> = {}): Card {
  sequence += 1
  return CardSchema.parse({
    id: `0f1c2f4e-6b7a-4d3e-8a91-${String(sequence).padStart(12, '0')}`, account_id: '11112f4e-6b7a-4d3e-8a91-2c5d7e9f0a1b', day: '2026-10-13', kind: 'PLAN',
    occurred_at: '2026-10-13T09:30:00+03:30', timeframe: null, body: '', profit_minor: null, loss_minor: null,
    sort_index: 0, created_at: '2026-10-13T09:30:00+03:30', updated_at: '2026-10-13T09:30:00+03:30', ...more,
  })
}
const member = (card: Card, state: ScenarioMember['state'] = 'open'): ScenarioMember => ({
  id: card.id, group_id: G, label: card.scenario_label, day: card.day, occurred_at: card.occurred_at, state, ticketed: false,
})

describe('openingExtras', () => {
  it('opens a new plan on «Main» (HOUG-1 item 8, his ruling; D-1026) — and with the suggested alternative when it is made from the calculator', () => {
    expect(openingExtras(undefined, undefined, [], null)).toEqual({ setup: 'NONE', label: '', alternativeTo: '', analysis: '', entryType: '' })
    expect(openingExtras(undefined, { symbol: 'XAUUSD' }, [], null).setup).toBe('NONE') // a seed naming no play: «Main» (D2)
    expect(openingExtras(undefined, { symbol: 'XAUUSD' }, [], 'the-plan-before').alternativeTo).toBe('the-plan-before')
  })

  it('a plan from outside text takes no suggestion: a row standing behind the calculator would join two plans unseen (D-1271)', () => {
    const outside = { source: 'PLAN_BLOCK', format_version: 2, block_sha256: 'a'.repeat(64), seen_at: '2026-12-23T08:00:00.000Z' } as const
    expect(openingExtras(undefined, { symbol: 'XAUUSD', outside }, [], 'the-plan-before').alternativeTo).toBe('')
  })

  it('opens a seeded plan with the seed’s setup, as a recorded trade opens with its plan’s', () => {
    expect(openingExtras(undefined, { setup_id: 'SP2L@1.0' }, [], null).setup).toBe('SP2L@1.0')
  })

  it('opens a saved plan with what it holds, its first alternative — and never the suggestion', () => {
    const sell = plan({ setup_id: 'NONE', scenario_label: 'Sell high', scenario_group_id: G, analysis_card_id: '0f1c2f4e-6b7a-4d3e-8a91-00000000aaaa' })
    const buy = plan({ scenario_group_id: G })
    expect(openingExtras(sell, undefined, [member(sell), member(buy)], 'the-plan-before')).toEqual({
      setup: 'NONE', label: 'Sell high', alternativeTo: buy.id, analysis: '0f1c2f4e-6b7a-4d3e-8a91-00000000aaaa', entryType: '',
    })
    expect(openingExtras(plan(), undefined, [], 'the-plan-before').alternativeTo).toBe('')
  })
})

describe('extraColumns', () => {
  it('stores nothing picked as null, a name trimmed, and a name of only spaces as no name', () => {
    expect(extraColumns({ setup: '', label: '', alternativeTo: '', analysis: '', entryType: '' })).toEqual({ setup_id: null, scenario_label: null, analysis_card_id: null, entry_type: null })
    expect(extraColumns({ setup: 'SP2L@1.0', label: '  Sell high ', alternativeTo: 'x', analysis: 'a', entryType: '' })).toEqual({ setup_id: 'SP2L@1.0', scenario_label: 'Sell high', analysis_card_id: 'a', entry_type: null })
    expect(extraColumns({ setup: '', label: '   ', alternativeTo: '', analysis: '', entryType: '' }).scenario_label).toBeNull()
  })

  it('never sends the alternative as a column: the group is the scenario route’s to write', () => {
    expect(Object.keys(extraColumns({ setup: '', label: '', alternativeTo: 'x', analysis: '', entryType: '' }))).toEqual(['setup_id', 'scenario_label', 'analysis_card_id', 'entry_type'])
  })
})

describe('the entry type (GREEN-3 A)', () => {
  it('opens a saved plan with its entry type, stores it as the column, and keeps it in a draft', () => {
    const typed = plan({ entry_type: 'FIRST_TOUCH' })
    const opened = openingExtras(typed, undefined, [], null)
    expect(opened.entryType).toBe('FIRST_TOUCH')
    expect(extraColumns(opened).entry_type).toBe('FIRST_TOUCH')
    expect(extrasFromDraft(extrasDraft(opened)).entryType).toBe('FIRST_TOUCH')
  })

  it('stores none chosen — and a word not of the eight — as null, never guessed', () => {
    const blank = openingExtras(undefined, undefined, [], null)
    expect(extraColumns(blank).entry_type).toBeNull()
    expect(extraColumns({ ...blank, entryType: 'SP2L' }).entry_type).toBeNull()
  })
})

describe('alternativeToSend', () => {
  const state = (alternativeTo: string) => ({ setup: '', label: '', alternativeTo, analysis: '', entryType: '' })

  it('says nothing when the box is as stored — an ordinary edit makes no second request', () => {
    expect(alternativeToSend(state(''), '')).toBeUndefined()
    expect(alternativeToSend(state('buy'), 'buy')).toBeUndefined()
  })

  it('names the plan chosen, and null when he cleared it', () => {
    expect(alternativeToSend(state('buy'), '')).toBe('buy')
    expect(alternativeToSend(state('third'), 'buy')).toBe('third')
    expect(alternativeToSend(state(''), 'buy')).toBeNull()
  })
})

describe('a draft', () => {
  it('holds the four and gives them back; a draft from before them gives the blanks', () => {
    const state = { setup: 'SP2L@1.0', label: 'فروش از سقف', alternativeTo: 'buy', analysis: 'read', entryType: '' }
    expect(extrasFromDraft(extrasDraft(state))).toEqual(state)
    expect(extrasFromDraft({ body: 'An old draft.', symbol: 'XAUUSD' })).toEqual({ setup: '', label: '', alternativeTo: '', analysis: '', entryType: '' })
  })

  it('keeps its keys apart from a position’s and a review’s', () => {
    expect(Object.keys(extrasDraft({ setup: '', label: '', alternativeTo: '', analysis: '', entryType: '' }))).toEqual(['planSetup', 'scenarioLabel', 'alternativeTo', 'analysis', 'entryType'])
  })
})

describe('choiceName and alternativeChoices', () => {
  it('reads a plan by his name for it, its symbol and its time — with the day when it is another day’s', () => {
    const named = plan({ scenario_label: 'Sell high', symbol: 'XAUUSD', direction: 'SHORT' })
    expect(choiceName({ ...named, label: named.scenario_label }, 'Plan', '2026-10-13')).toBe('Sell high · XAUUSD · 09:30')
    expect(choiceName({ ...named, label: null }, 'Plan', '2026-10-14')).toBe('Plan · XAUUSD · 13 Oct 09:30')
    expect(choiceName({ ...plan(), label: null }, 'Plan', '2026-10-13')).toBe('Plan · 09:30')
  })

  it('offers the open plans but itself, and keeps a sibling that is no longer open', () => {
    const [sell, buy, other] = [plan({ scenario_group_id: G, scenario_label: 'Sell high' }), plan({ scenario_group_id: G, scenario_label: 'Buy pullback' }), plan({ scenario_label: 'Other' })]
    // `buy` was filled: it is off the open list, and still this plan's alternative.
    const choices = alternativeChoices(sell.id, [sell, other], [member(sell), member(buy, 'filled')], 'Plan', '2026-10-13')
    expect(choices).toEqual([{ id: other.id, name: 'Other · 09:30' }, { id: buy.id, name: 'Buy pullback · 09:30' }])
  })

  it('offers every open plan to a new one, each once', () => {
    const [sell, buy] = [plan({ scenario_group_id: G }), plan({ scenario_group_id: G })]
    expect(alternativeChoices(undefined, [sell, buy], [member(sell), member(buy)], 'Plan', '2026-10-13').map((one) => one.id)).toEqual([sell.id, buy.id])
  })
})

/** PLAY-1A (his Q4, D-992): the one field that blocks the plan form's save — a play, or «Main», never blank. */
describe('playMissing', () => {
  // A new plan opens on «Main» (D-1026): blank is a chip he cleared, or an old plan saved with none.
  const blank = { ...openingExtras(undefined, undefined, [], null), setup: '' }
  it('refuses a plan with no play pressed', () => {
    expect(playMissing(blank)).toBe(true)
  })
  it('takes a play, and «Main» — a decision, not a blank', () => {
    expect(playMissing({ ...blank, setup: 'SP2L@1.0' })).toBe(false)
    expect(playMissing({ ...blank, setup: 'NONE' })).toBe(false)
  })
})

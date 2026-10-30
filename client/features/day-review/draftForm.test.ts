import { describe, expect, it } from 'vitest'

import type { DraftTradeView } from '../../../shared/ai/evening.ts'
import { proposalsOf, stillDraft, textsOfDraft } from './draftForm.ts'
import { EMPTY_TEXTS } from './reviewDraft.ts'

/**
 * Red-proofs, each against this file alone: `stillDraft`'s `!== ''` dropped (an empty line marked as Claude's); the
 * applied check of the tags made `some` (one of two tags on the card read as all of them).
 */
const DRAFT = { best: 'منتظر ستاپ ماندم', mistake: '', tomorrow: 'فقط از پلن' }
const TRADE: DraftTradeView = {
  card_id: 't', time: '15:21', label: 'XAUUSD SHORT', mistake_tags: [], proposed_mistakes: [], closing: { card_id: 'r', exit_why: null }, proposed_exit_why: null,
}

describe('the draft in the review form', () => {
  it('opens the form with the draft’s three lines and no rating — empty with no draft', () => {
    expect(textsOfDraft(DRAFT)).toEqual({ ...DRAFT, discipline: '' })
    expect(textsOfDraft(null)).toEqual(EMPTY_TEXTS)
  })

  it('marks a line while it is exactly the draft’s — never an empty one, and not after one character changed', () => {
    const texts = textsOfDraft(DRAFT)
    expect(stillDraft(texts, DRAFT, 'best')).toBe(true)
    expect(stillDraft(texts, DRAFT, 'mistake')).toBe(false)
    expect(stillDraft({ ...texts, best: `${DRAFT.best}.` }, DRAFT, 'best')).toBe(false)
    expect(stillDraft(texts, null, 'best')).toBe(false)
  })
})

describe('a trade’s proposals', () => {
  it('offers a reason only for a trade that closed, and tags only when some were proposed', () => {
    expect(proposalsOf(TRADE)).toEqual([])
    expect(proposalsOf({ ...TRADE, closing: null, proposed_exit_why: null, proposed_mistakes: ['CHASED'] })).toEqual([{ what: 'tags', values: ['CHASED'], applied: false }])
    expect(proposalsOf({ ...TRADE, proposed_exit_why: 'FEAR' })).toEqual([{ what: 'exit', value: 'FEAR', applied: false }])
  })

  it('reads a proposal already on the card as applied — every proposed tag, not one of them', () => {
    expect(proposalsOf({ ...TRADE, closing: { card_id: 'r', exit_why: 'FEAR' }, proposed_exit_why: 'FEAR' })[0]?.applied).toBe(true)
    expect(proposalsOf({ ...TRADE, mistake_tags: ['CHASED'], proposed_mistakes: ['CHASED', 'REVENGE'] })[0]?.applied).toBe(false)
    expect(proposalsOf({ ...TRADE, mistake_tags: ['CHASED', 'REVENGE'], proposed_mistakes: ['CHASED', 'REVENGE'] })[0]?.applied).toBe(true)
  })
})

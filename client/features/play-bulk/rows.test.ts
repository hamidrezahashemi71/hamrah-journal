import { describe, expect, it } from 'vitest'

import { BULK_REFS_MAX, type BulkUnchanged, type PlayBulkPreview } from '../../../shared/schemas/play-bulk.ts'
import { PLAY_TAG_MAX } from '../../../shared/schemas/play-tag.ts'
import { ApiRefusal } from '../../app/errors.ts'
import { askedKey, footMessage, staying, undoHeldBy } from './rows.ts'
import { heldCardsOf } from './useBulkUndo.tsx'

/**
 * **What the bulk dialog says and allows** (SETUP-BULK-1, D-1190) — pure. Red-proofs, this file alone: the key without the play;
 * the stale line before what shuts the press; a card left out of the undo's reasons.
 */
const answered = (blocked: PlayBulkPreview['blocked']): PlayBulkPreview => ({ blocked } as PlayBulkPreview)
const ask = (count: number, target: string | null) => ({ refs: Array.from({ length: count }, (_, index) => `T-${String(index)}`), target })

describe('the question an answer belongs to', () => {
  it('is another once a code or the play is another — and their order is part of it', () => {
    const asked = { refs: ['T-AAAAA', 'P-BBBBB'], target: 'one' }
    expect(askedKey({ ...asked })).toBe(askedKey(asked))
    expect(askedKey({ ...asked, target: 'two' })).not.toBe(askedKey(asked))
    expect(askedKey({ ...asked, target: null })).not.toBe(askedKey(asked))
    expect(askedKey({ ...asked, refs: ['T-AAAAA'] })).not.toBe(askedKey(asked))
  })
})

describe('the one line beside the press', () => {
  it('says what keeps it shut first, then what changed since, then what is missing — and nothing while nothing is', () => {
    expect(footMessage(ask(BULK_REFS_MAX + 1, 'one'), answered('SIM'), true)).toEqual({ say: 'too-many', max: BULK_REFS_MAX })
    expect(footMessage(ask(1, 'one'), answered('SIM'), true)).toEqual({ say: 'sim' })
    expect(footMessage(ask(1, 'one'), answered('RETIRED'), true)).toEqual({ say: 'retired' })
    expect(footMessage(ask(1, 'one'), answered('TOO_MANY'), false)).toEqual({ say: 'too-many', max: PLAY_TAG_MAX })
    expect(footMessage(ask(1, 'one'), answered(null), true)).toEqual({ say: 'stale' })
    expect(footMessage(ask(1, null), answered(null), false)).toEqual({ say: 'pick' })
    expect(footMessage(ask(0, null), answered(null), false)).toBeNull()
    expect(footMessage(ask(BULK_REFS_MAX, 'one'), null, false)).toBeNull()
  })
})

describe('what stays, and what keeps the undo from being done', () => {
  it('puts the codes of no card on one line, and every other card on its own', () => {
    const open: BulkUnchanged = { ref: 'T-AAAAA', reason: { code: 'OPEN' }, row: null }
    const missing = (ref: string): BulkUnchanged => ({ ref, reason: { code: 'NOT_FOUND' }, row: null })
    expect(staying([missing('T-BBBBB'), open, missing('T-CCCCC')])).toEqual({ missing: ['T-BBBBB', 'T-CCCCC'], rows: [open] })
  })

  it('names every card under its reason, in one order, and reads the same list off a refusal', () => {
    const refused = [{ ref: 'P-00001', why: 'BINNED' }, { ref: 'T-00002', why: 'CHANGED' }, { ref: 'T-00003', why: 'CHECKLIST' }, { ref: 'T-00004', why: 'CHANGED' }] as const
    const held = [{ why: 'CHANGED', refs: ['T-00002', 'T-00004'] }, { why: 'BINNED', refs: ['P-00001'] }, { why: 'CHECKLIST', refs: ['T-00003'] }]
    expect(undoHeldBy(refused)).toEqual(held)
    expect(undoHeldBy([])).toEqual([])
    expect(heldCardsOf(new ApiRefusal('x', 'CHANGED', { cards: refused }))).toEqual(held)
    expect(heldCardsOf(new ApiRefusal('x', 'NOT_LAST', {}))).toEqual([])
    expect(heldCardsOf(new Error('x'))).toEqual([])
  })
})

import { describe, expect, it } from 'vitest'

import {
  decideDraft,
  draftFingerprint,
  draftKey,
  draftSlot,
  lostImagesNotice,
  parseDraft,
  serialiseDraft,
  type CardDraft,
  type DraftContent,
} from './draft.ts'

const CONTENT: DraftContent = {
  day: '2026-09-09',
  instantDate: '2026-09-09',
  time: '23:30',
  values: { body: 'XAUUSD روند صعودی', timeframe: 'H4' },
  pendingImageCount: 2,
}

const SAVED_AT = '2026-09-09T23:31:00+03:30'

function makeDraft(overrides: Partial<CardDraft> = {}): CardDraft {
  return { v: 1, savedAt: SAVED_AT, cardUpdatedAt: null, ...CONTENT, ...overrides }
}

describe('draftSlot', () => {
  it('uses the card id when editing', () => {
    expect(draftSlot('card-1', 'ANALYSIS')).toBe('card-1')
  })

  /**
   * The kind has to be in a new card's slot. Without it a half-written Analysis is restored into
   * the next new Note — its text landing in a form with entirely different fields.
   */
  it('distinguishes a new card of one kind from a new card of another', () => {
    expect(draftSlot(undefined, 'ANALYSIS')).not.toBe(draftSlot(undefined, 'NOTE'))
  })
})

describe('draftKey', () => {
  it('separates accounts, days and slots', () => {
    const base = draftKey('acc-1', '2026-09-09', 'new:NOTE')

    expect(draftKey('acc-2', '2026-09-09', 'new:NOTE')).not.toBe(base)
    expect(draftKey('acc-1', '2026-09-10', 'new:NOTE')).not.toBe(base)
    expect(draftKey('acc-1', '2026-09-09', 'card-1')).not.toBe(base)
  })

  /** Versioned, so a future shape change cannot read an old draft into a form that has moved on. */
  it('carries the schema version', () => {
    expect(draftKey('acc-1', '2026-09-09', 'new:NOTE')).toContain('v1')
  })
})

describe('serialiseDraft / parseDraft', () => {
  it('round-trips every field, Farsi included', () => {
    expect(parseDraft(serialiseDraft(CONTENT, SAVED_AT, null))).toEqual(makeDraft())
  })

  it('keeps money exactly as typed rather than as a number', () => {
    const typed: DraftContent = { ...CONTENT, values: { profit: '125.5', loss: '' } }
    expect(parseDraft(serialiseDraft(typed, SAVED_AT, null))?.values).toEqual({
      profit: '125.5',
      loss: '',
    })
  })

  /**
   * Storage is untrusted input — an older build, a half-written value, someone with devtools open.
   * Every one of these has to yield "no draft" rather than a half-applied form.
   */
  it.each([
    ['nothing stored', null],
    ['not JSON at all', '{oh no'],
    ['JSON that is not an object', '42'],
    ['a draft from a future version', '{"v":2,"savedAt":"x","day":"d","instantDate":"d","time":"t","values":{},"pendingImageCount":0,"cardUpdatedAt":null}'],
    ['a missing field', '{"v":1,"savedAt":"x","day":"d"}'],
    ['values that are not strings', '{"v":1,"savedAt":"x","day":"d","instantDate":"d","time":"t","values":{"body":7},"pendingImageCount":0,"cardUpdatedAt":null}'],
    ['a negative image count', '{"v":1,"savedAt":"x","day":"d","instantDate":"d","time":"t","values":{},"pendingImageCount":-1,"cardUpdatedAt":null}'],
  ])('refuses %s', (_label, raw) => {
    expect(parseDraft(raw)).toBeNull()
  })
})

describe('decideDraft', () => {
  it('has nothing to say when there is no draft', () => {
    expect(decideDraft(null, null).status).toBe('none')
    expect(decideDraft(null, '2026-09-09T23:30:00+03:30').status).toBe('none')
  })

  it('restores a draft for a card that does not exist yet', () => {
    expect(decideDraft(makeDraft(), null).status).toBe('restore')
  })

  it('restores when the card has not changed since the draft was written', () => {
    const at = '2026-09-09T23:30:00+03:30'
    expect(decideDraft(makeDraft({ cardUpdatedAt: at }), at).status).toBe('restore')
  })

  /**
   * **The case the whole conflict policy exists for.**
   *
   * He edits a card, reloads with the draft unsaved, and the card itself moved in between — a
   * second tab, or the row half of a partly-failed save (D-057). Applying the draft would silently
   * revert whatever the server now holds, with nothing on screen saying so.
   */
  it('only offers a draft written before the card changed', () => {
    const decision = decideDraft(
      makeDraft({ cardUpdatedAt: '2026-09-09T23:30:00+03:30' }),
      '2026-09-10T08:00:00+03:30',
    )
    expect(decision.status).toBe('offer')
  })

  /** The shapes should not disagree; when they do, the cautious branch is the right one. */
  it('offers rather than restores when a draft claims no card but one exists', () => {
    expect(decideDraft(makeDraft({ cardUpdatedAt: null }), '2026-09-10T08:00:00+03:30').status).toBe(
      'offer',
    )
  })
})

describe('draftFingerprint', () => {
  it('is equal for identical content', () => {
    expect(draftFingerprint(CONTENT)).toBe(draftFingerprint({ ...CONTENT }))
  })

  /**
   * Field order must not matter: `values` is assembled by each Form as an object literal, and an
   * unstable fingerprint would write a draft on every render.
   */
  it('does not depend on the order the kind listed its fields', () => {
    const reordered: DraftContent = {
      ...CONTENT,
      values: { timeframe: 'H4', body: 'XAUUSD روند صعودی' },
    }
    expect(draftFingerprint(reordered)).toBe(draftFingerprint(CONTENT))
  })

  it.each([
    ['the day', { day: '2026-09-10' }],
    ['the instant date', { instantDate: '2026-09-10' }],
    ['the time', { time: '23:31' }],
    ['a field value', { values: { body: 'different', timeframe: 'H4' } }],
    ['the staged image count', { pendingImageCount: 3 }],
  ])('changes when %s changes', (_label, change) => {
    expect(draftFingerprint({ ...CONTENT, ...change })).not.toBe(draftFingerprint(CONTENT))
  })
})

describe('lostImagesNotice', () => {
  /**
   * The sentence that makes a restored draft honest. A draft holds text; staged screenshots are
   * `File` objects and cannot be serialised — so restoring the words of an entry he had already
   * pasted charts into, without saying so, is worse than restoring nothing at all.
   */
  it('says nothing when nothing was staged', () => {
    expect(lostImagesNotice(0)).toBeNull()
    expect(lostImagesNotice(-1)).toBeNull()
  })

  it('is singular for one and plural for more, and says what to do', () => {
    expect(lostImagesNotice(1)).toBe(
      'One screenshot was not saved with this draft — paste it again.',
    )
    expect(lostImagesNotice(3)).toBe(
      '3 screenshots were not saved with this draft — paste them again.',
    )
  })
})

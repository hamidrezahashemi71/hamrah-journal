import { describe, expect, it } from 'vitest'

import { addedText, liveAnnotationOf, type AnnotationInput } from './annotation.ts'

/**
 * **When his save is a moment of an open position, and what it says** (LIVE-1) — worked by hand. Red-proofs, each
 * against this file alone: the actor condition dropped (the sync case red); the removal-only rule dropped (its case
 * red); `addedText` counting UTF-16 units instead of code points (the emoji case red).
 */
const EDIT: AnnotationInput = {
  by: 'owner',
  annotated: true,
  open: true,
  revision: { changes: [{ field: 'body', from: 'Long from the sweep.', to: 'Long from the sweep.\nمارکت یک کف بالاتر ساخت' }], images_added: [] },
}

describe('liveAnnotationOf', () => {
  it('files his edit of an open, annotated trade, its body the text he added', () => {
    expect(liveAnnotationOf(EDIT)).toEqual({ body: 'مارکت یک کف بالاتر ساخت' })
  })

  it('files nothing a sync, the system or a restore wrote, whatever it changed', () => {
    for (const by of ['sync', 'system', 'restore'] as const) expect(liveAnnotationOf({ ...EDIT, by }), by).toBeNull()
  })

  it('files nothing for a closed position, or a kind whose positions are not annotated (a #plan)', () => {
    expect(liveAnnotationOf({ ...EDIT, open: false })).toBeNull()
    expect(liveAnnotationOf({ ...EDIT, annotated: false })).toBeNull()
  })

  it('files a field he changed or a screenshot he pasted with no text, and nothing for an image removed alone', () => {
    expect(liveAnnotationOf({ ...EDIT, revision: { changes: [{ field: 'risk_pct_bp', from: 100, to: 50 }], images_added: [] } })).toEqual({ body: '' })
    expect(liveAnnotationOf({ ...EDIT, revision: { changes: [], images_added: [{ path: '2026/11/a.png', name: 'chart.png' }] } })).toEqual({ body: '' })
    expect(liveAnnotationOf({ ...EDIT, revision: { changes: [], images_added: [] } })).toBeNull()
  })
})

describe('addedText', () => {
  it('is a line appended under his notes, trimmed', () => {
    expect(addedText('Long.', 'Long.\n\nStop to break-even. ')).toBe('Stop to break-even.')
  })

  it('is the new words where he changed some in the middle', () => {
    expect(addedText('Target 4400 then out.', 'Target 4412 then out.')).toBe('12')
    expect(addedText('Hold to the target.', 'Hold half to the target.')).toBe('half')
  })

  it('is the whole text on a card that had none, and nothing when text was only deleted', () => {
    expect(addedText(null, 'First note.')).toBe('First note.')
    expect(addedText('Long. Stop moved.', 'Long.')).toBe('')
  })

  it('never cuts an emoji or a ZWNJ-joined Farsi word in two', () => {
    expect(addedText('ok', 'ok 👍🏽')).toBe('👍🏽')
    expect(addedText('بازار', 'بازار می‌رود')).toBe('می‌رود')
  })
})

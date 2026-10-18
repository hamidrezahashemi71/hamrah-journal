import { describe, expect, it } from 'vitest'

import type { Card } from '../schemas/card.ts'
import { diffCards, initialChanges, normalForm } from './diff.ts'

/**
 * **What counts as a change** (FIELD-1E, D-603) — the normalisation's edges, pure: line ends, edge spaces, an empty
 * text, the same instant at two offsets, a list in another order, an object's keys in another order. Each side is
 * written as it was stored, never as its normal form.
 */
const card = { body: 'a', occurred_at: '2026-10-18T18:00:00+03:30', mistake_tags: null, checklist_answers: null, stop_price_scaled: 100 } as unknown as Card
const changed = (over: Partial<Card>): string[] => diffCards(card, { ...card, ...over }).map((change) => change.field)

describe('normalisation', () => {
  it.each<[string, Partial<Card>]>([
    ['a CRLF for an LF', { body: 'a' }],
    ['edge spaces', { body: '  a \n' }],
    ['the same instant in UTC', { occurred_at: '2026-10-18T14:30:00Z' }],
    ['the same instant with seconds written out', { occurred_at: '2026-10-18T18:00:00.000+03:30' }],
  ])('%s is not a change', (_label, over) => {
    expect(changed(over)).toEqual([])
  })

  it('treats an empty or blank text as no value, and 0 as a value', () => {
    expect(normalForm('body', '')).toBeNull()
    expect(normalForm('body', ' \r\n ')).toBeNull()
    expect(normalForm('body', '\u00a0')).not.toBeNull()
    expect(normalForm('stop_price_scaled', 0)).not.toBeNull()
    expect(changed({ stop_price_scaled: null })).toEqual(['stop_price_scaled'])
  })

  it('reads a list in any order, and an object’s keys in any order, as the same value', () => {
    expect(normalForm('mistake_tags', ['MOVED_STOP', 'CHASED'])).toBe(normalForm('mistake_tags', ['CHASED', 'MOVED_STOP']))
    expect(normalForm('checklist_answers', { 2: 'NO', 1: 'YES' })).toBe(normalForm('checklist_answers', { 1: 'YES', 2: 'NO' }))
    expect(normalForm('mistake_tags', [])).toBeNull()
    expect(normalForm('checklist_answers', {})).toBeNull()
  })

  it('writes each side as stored, never its normal form', () => {
    expect(diffCards(card, { ...card, body: 'b\r\n' })).toEqual([{ field: 'body', from: 'a', to: 'b\r\n' }])
  })

  it('starts revision 0 from every watched value, and leaves out what is empty', () => {
    expect(initialChanges({ ...card, body: '   ' }).map((change) => change.field)).toEqual(['occurred_at', 'stop_price_scaled'])
  })
})

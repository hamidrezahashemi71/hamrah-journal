import { describe, expect, it } from 'vitest'

import { transportKeyOf } from './transportKeys.ts'

const chord = (key: string, held: { shiftKey?: boolean; ctrlKey?: boolean } = {}) =>
  ({ key, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...held })
const BODY = { tagName: 'BODY' }

describe('the transport bar’s keys', () => {
  it('Space plays or pauses; the forward arrow is one bar; Shift with it the next day', () => {
    expect(transportKeyOf(chord(' '), 'ltr', BODY)).toBe('toggle')
    expect(transportKeyOf(chord('ArrowRight'), 'ltr', BODY)).toBe('step')
    expect(transportKeyOf(chord('ArrowRight', { shiftKey: true }), 'ltr', BODY)).toBe('next_day')
  })

  it('reads forward the way the day tabs run: ← in Farsi', () => {
    expect(transportKeyOf(chord('ArrowLeft'), 'rtl', BODY)).toBe('step')
    expect(transportKeyOf(chord('ArrowLeft', { shiftKey: true }), 'rtl', BODY)).toBe('next_day')
    expect(transportKeyOf(chord('ArrowRight'), 'rtl', BODY)).toBeNull()
  })

  it('leaves the backward arrow to the journal — the played clock never goes back', () => {
    expect(transportKeyOf(chord('ArrowLeft'), 'ltr', BODY)).toBeNull()
  })

  it('takes nothing typed into a field, held with Ctrl, or Space on something Space presses', () => {
    expect(transportKeyOf(chord(' '), 'ltr', { tagName: 'TEXTAREA' })).toBeNull()
    expect(transportKeyOf(chord('ArrowRight'), 'ltr', { tagName: 'INPUT' })).toBeNull()
    expect(transportKeyOf(chord('ArrowRight', { ctrlKey: true }), 'ltr', BODY)).toBeNull()
    expect(transportKeyOf(chord(' '), 'ltr', { tagName: 'button' })).toBeNull()
    expect(transportKeyOf(chord('ArrowRight'), 'ltr', { tagName: 'BUTTON' })).toBe('step')
    expect(transportKeyOf(chord('k'), 'ltr', BODY)).toBeNull()
  })
})

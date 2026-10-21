import { describe, expect, it } from 'vitest'

import { markAsked, MOOD_ASK_PIN_KEY, MOOD_ASKED_STORAGE_KEY, wasAsked } from './moodAsked.ts'

/**
 * **The picker opens by itself once a day** (GREEN-2 item 2a, D-669). Pure: a map stands in for `localStorage`.
 * Red-proofs, each against this file alone: asked kept per day alone (another account's ask counted); a broken record
 * read as an error — each turned a case below red.
 */
function memory(initial: Record<string, string> = {}) {
  const items = new Map(Object.entries(initial))
  return { getItem: (key: string) => items.get(key) ?? null, setItem: (key: string, value: string) => { items.set(key, value) } }
}

describe('whether the picker asked today', () => {
  it('asks on the first open of a day, and not again that day', () => {
    const store = memory()
    expect(wasAsked(() => store, 'a', '2026-10-21')).toBe(false)
    expect(markAsked(() => store, 'a', '2026-10-21')).toBe(true)
    expect(wasAsked(() => store, 'a', '2026-10-21')).toBe(true)
  })

  it('asks again the next day, and on another account the same day', () => {
    const store = memory()
    markAsked(() => store, 'a', '2026-10-21')
    expect(wasAsked(() => store, 'a', '2026-10-22')).toBe(false)
    expect(wasAsked(() => store, 'b', '2026-10-21')).toBe(false)
    markAsked(() => store, 'b', '2026-10-21')
    expect(wasAsked(() => store, 'a', '2026-10-21')).toBe(true)
  })

  it('never asks under the test harness’s pin, and asks as usual under any other value of it', () => {
    expect(wasAsked(() => memory({ [MOOD_ASK_PIN_KEY]: 'never' }), 'a', '2026-10-21')).toBe(true)
    expect(wasAsked(() => memory({ [MOOD_ASK_PIN_KEY]: 'always' }), 'a', '2026-10-21')).toBe(false)
  })

  it('reads a broken record, or storage that throws, as not asked — and a refused write as false', () => {
    expect(wasAsked(() => memory({ [MOOD_ASKED_STORAGE_KEY]: '[' }), 'a', '2026-10-21')).toBe(false)
    expect(wasAsked(() => { throw new Error('blocked') }, 'a', '2026-10-21')).toBe(false)
    expect(markAsked(() => ({ getItem: () => null, setItem: () => { throw new Error('quota') } }), 'a', '2026-10-21')).toBe(false)
  })
})

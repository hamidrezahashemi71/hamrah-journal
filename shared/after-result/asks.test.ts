import { describe, expect, it } from 'vitest'

import { NO_SETUP_ID } from '../schemas/setup.ts'
import { ASKED_KINDS, asksTrigger, playKindOf, TRIGGER_PLAN_AGE_MIN } from './asks.ts'

/** HOUG-1 item 6 as amended, N = 15 (the owner's ruling of 2026-11-19). */
describe('who is asked «چه چیزی مرا وارد کرد؟»', () => {
  it('reads the built-in as the main path, a blank as never tagged, any other as a book play', () => {
    expect(playKindOf(NO_SETUP_ID)).toBe('MAIN')
    expect(playKindOf(null)).toBe('UNTAGGED')
    expect(playKindOf('setup-play-1')).toBe('BOOK')
  })

  it('asks every trade of the main path and every trade never tagged, whatever its plan’s age', () => {
    expect(asksTrigger('MAIN', 600)).toBe(true)
    expect(asksTrigger('UNTAGGED', 600)).toBe(true)
  })

  it('asks a book play planned fewer than 15 minutes before the fill, or with no plan, and no other', () => {
    expect(TRIGGER_PLAN_AGE_MIN).toBe(15)
    expect(asksTrigger('BOOK', 14)).toBe(true)
    expect(asksTrigger('BOOK', 15)).toBe(false)
    expect(asksTrigger('BOOK', null)).toBe(true)
  })

  it('is asked about the kind a result settles — the #trade — read off the registry', () => {
    expect(ASKED_KINDS).toEqual(['TRADE'])
  })
})

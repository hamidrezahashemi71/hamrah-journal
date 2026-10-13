import { describe, expect, it } from 'vitest'

import { answersOf, charactersLeft, draftKey, EMPTY_TEXTS, forgetDraft, readDraft, textsOf, writeDraft, type ReviewTexts } from './reviewDraft.ts'

/** A Map behind the storage's three calls — and a storage that throws when it is merely touched (a blocked browser). */
function memory() {
  const held = new Map<string, string>()
  const storage = () => ({
    getItem: (key: string): string | null => held.get(key) ?? null,
    setItem: (key: string, value: string): void => { held.set(key, value) },
    removeItem: (key: string): void => { held.delete(key) },
  })
  return { held, storage }
}
const blocked = (): never => { throw new Error('storage is blocked') }

const TYPED: ReviewTexts = { best: 'منتظر ستاپ ماندم', mistake: '', tomorrow: 'فقط SP2L', discipline: '4' }
const KEY = draftKey('account', '2026-10-12')

describe('a review’s draft', () => {
  it('is kept per account and per day, and comes back as it was typed', () => {
    const { storage } = memory()
    writeDraft(storage, KEY, TYPED, EMPTY_TEXTS)
    expect(readDraft(storage, KEY)).toEqual(TYPED)
    expect(readDraft(storage, draftKey('account', '2026-10-13'))).toBeNull()
    expect(readDraft(storage, draftKey('another', '2026-10-12'))).toBeNull()
  })

  it('leaves nothing behind for a form that holds what it opened with', () => {
    const { storage, held } = memory()
    writeDraft(storage, KEY, TYPED, EMPTY_TEXTS)
    writeDraft(storage, KEY, EMPTY_TEXTS, EMPTY_TEXTS)
    expect(held.size).toBe(0)
  })

  it('is forgotten once the review is saved', () => {
    const { storage, held } = memory()
    writeDraft(storage, KEY, TYPED, EMPTY_TEXTS)
    forgetDraft(storage, KEY)
    expect(held.size).toBe(0)
  })

  it('never throws on storage that cannot be used, or on text that is not a draft', () => {
    const { storage, held } = memory()
    expect(readDraft(blocked, KEY)).toBeNull()
    expect(() => { writeDraft(blocked, KEY, TYPED, EMPTY_TEXTS) }).not.toThrow()
    expect(() => { forgetDraft(blocked, KEY) }).not.toThrow()
    held.set(KEY, '{"best": 4}')
    expect(readDraft(storage, KEY)).toBeNull()
    held.set(KEY, 'not json')
    expect(readDraft(storage, KEY)).toBeNull()
  })
})

describe('what the form sends', () => {
  it('is each answer as one trimmed line, and the rating as a number — or null when he gave none', () => {
    expect(answersOf({ best: '  صبر کردم \n', mistake: 'two\nlines', tomorrow: '', discipline: '4' })).toEqual({ best: 'صبر کردم', mistake: 'two lines', tomorrow: '', discipline: 4 })
    expect(answersOf(EMPTY_TEXTS)).toEqual({ best: '', mistake: '', tomorrow: '', discipline: null })
    expect(answersOf({ ...EMPTY_TEXTS, discipline: '6' })?.discipline).toBeNull()
  })

  it('is nothing at all while an answer is over 120 characters', () => {
    expect(answersOf({ ...EMPTY_TEXTS, best: 'ص'.repeat(120) })).not.toBeNull()
    expect(answersOf({ ...EMPTY_TEXTS, best: 'ص'.repeat(121) })).toBeNull()
    expect([charactersLeft('ص'.repeat(118)), charactersLeft('ص'.repeat(121))]).toEqual([2, -1])
  })

  it('opens on a saved review’s own answers', () => {
    expect(textsOf({ best: 'a', mistake: '', tomorrow: 'b', discipline: null })).toEqual({ best: 'a', mistake: '', tomorrow: 'b', discipline: '' })
    expect(textsOf({ best: 'a', mistake: '', tomorrow: 'b', discipline: 3 }).discipline).toBe('3')
  })
})

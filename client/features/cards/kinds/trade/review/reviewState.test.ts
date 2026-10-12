import { describe, expect, it } from 'vitest'

import { MISTAKES } from '../../../../../../shared/mistakes/index.ts'
import type { Setup } from '../../../../../../shared/schemas/setup.ts'
import { SETUPS_BEFORE_0029 } from '../../../../../../shared/settings-before-0029.ts'
import { wordsFor } from '../../../../../app/locale/words.ts'
import { REVIEW_WORDS } from './locale/index.ts'
import { NO_REVIEW, openingReview, reviewColumns, reviewDraft, reviewFromDraft, setupShown, withAnswer, withMistake } from './reviewState.ts'
import { itemLabel, setupName } from './setupName.ts'

/**
 * **A trade's review in the form, the names of his setups, and the words of the mistake registry** (session 6). Pure.
 *
 * **Reworked in SET-1 (0029), nothing weakened**: the setups are rows of the Settings list, so every function here is
 * given the list — the two rows every journal begins with. What was "every checklist item has words in both
 * languages" is now "every item reads as the wording its row holds": the wording is his, one per item, and SP2L
 * v1.0's are the Farsi he approved, in either language's interface (D-507).
 *
 * Red-proofs, each run against this file alone: a blank select saved as `'NO'`; another setup's answers saved under
 * the chosen one; an unticked mistake still saved; a draft's lists not restored; a mistake with no Farsi words;
 * `setupName` answering "no setup" for a setup the list does not hold; `itemLabel` reading another setup's item of the
 * same id — each turned a case below red.
 */
const SETUPS = SETUPS_BEFORE_0029
const columns = (state: Parameters<typeof reviewColumns>[0]) => reviewColumns(state, SETUPS)
describe('reviewColumns', () => {
  it('saves nothing for a review nobody answered: four nulls, never a "no"', () => {
    expect(columns(NO_REVIEW)).toEqual({ setup_id: null, checklist_answers: null, plan_adherence: null, mistake_tags: null })
    expect(columns(openingReview(undefined))).toEqual(columns(NO_REVIEW))
  })

  it('saves what he picked, the tags in the registry’s order', () => {
    const picked = withMistake(withMistake(withAnswer(withAnswer({ ...NO_REVIEW, setup: 'SP2L@1.0', adherence: 'PARTLY' }, '3', 'NO'), '1', 'YES'), 'MOVED_STOP', true), 'CHASED', true)
    expect(columns(picked)).toEqual({
      setup_id: 'SP2L@1.0', checklist_answers: { 1: 'YES', 3: 'NO' }, plan_adherence: 'PARTLY', mistake_tags: ['CHASED', 'MOVED_STOP'],
    })
  })

  it('un-answers an item set back to blank, and unticks a mistake', () => {
    const answered = withMistake(withAnswer({ ...NO_REVIEW, setup: 'SP2L@1.0' }, '1', 'YES'), 'CHASED', true)
    expect(columns(withMistake(withAnswer(answered, '1', ''), 'CHASED', false))).toMatchObject({ checklist_answers: null, mistake_tags: null })
  })

  it('keeps the answers in the form when the setup changes, saves none under a setup that has no such item, and brings them back', () => {
    const answered = withAnswer({ ...NO_REVIEW, setup: 'SP2L@1.0' }, '1', 'YES')
    const elsewhere = { ...answered, setup: 'NONE' }
    expect(elsewhere.answers).toEqual({ 1: 'YES' })
    expect(columns(elsewhere)).toMatchObject({ setup_id: 'NONE', checklist_answers: null })
    expect(columns({ ...elsewhere, setup: '' })).toMatchObject({ setup_id: null, checklist_answers: null })
    expect(columns({ ...elsewhere, setup: 'SP2L@1.0' })).toMatchObject({ checklist_answers: { 1: 'YES' } })
  })

  it('opens an existing card with exactly what it holds', () => {
    const card = { setup_id: 'SP2L@1.0', checklist_answers: { 2: 'NO' }, plan_adherence: 'YES', mistake_tags: ['OVERSIZED'] } as const
    expect(columns(openingReview({ ...card, checklist_answers: { ...card.checklist_answers }, mistake_tags: [...card.mistake_tags] }))).toEqual(card)
  })
})

describe('a review in a draft', () => {
  it('survives as text and comes back as it was — "nothing is lost"', () => {
    const picked = withMistake(withAnswer({ ...NO_REVIEW, setup: 'SP2L@1.0', adherence: 'NO' }, '5', 'NO'), 'REVENGE', true)
    const draft = reviewDraft(picked)
    for (const value of Object.values(draft)) expect(typeof value).toBe('string')
    expect(reviewFromDraft(draft)).toEqual(picked)
  })

  it('reads a draft from before these fields, or a damaged one, as nothing answered — never a throw', () => {
    expect(reviewFromDraft({})).toEqual(NO_REVIEW)
    expect(reviewFromDraft({ setup: 'SP2L@1.0', answers: '{not json', mistakes: '"CHASED"' })).toEqual({ ...NO_REVIEW, setup: 'SP2L@1.0' })
  })
})

describe('setupShown', () => {
  const first = { id: 'leg-1', mt5_ticket: 'DEAL:70', setup_id: 'SP2L@1.0' } as const
  it('gives a leg its first leg’s setup until it has its own, and never the card’s own back as inherited', () => {
    expect(setupShown({ id: 'leg-2', pyramid_id: 'DEAL:70' }, null, 'DEAL:70', [first])).toEqual({ id: 'SP2L@1.0', inherited: true })
    expect(setupShown({ id: 'leg-2', pyramid_id: 'DEAL:70' }, 'NONE', 'DEAL:70', [first])).toEqual({ id: 'NONE', inherited: false })
    expect(setupShown({ id: 'leg-1', pyramid_id: 'DEAL:70' }, null, 'DEAL:70', [{ ...first, setup_id: null }])).toBeNull()
    expect(setupShown({ id: 'leg-1', pyramid_id: 'DEAL:70' }, null, 'DEAL:70', [first])).toBeNull()
    expect(setupShown(undefined, null, null, [first])).toBeNull()
  })
})

describe('the names of his setups, and the mistakes’ words', () => {
  it.each(['en', 'fa'] as const)('names every setup in %s, reads every checklist item as its row’s wording, and has words for every mistake', (language) => {
    const words = wordsFor(REVIEW_WORDS, language)
    for (const setup of SETUPS) {
      expect(setupName(setup.id, words, SETUPS)).not.toBe('')
      expect(setupName(setup.id, words, SETUPS)).not.toBe(setup.id)
      for (const item of setup.checklist) expect(itemLabel(setup.id, item.item_id, SETUPS), `${setup.id} item ${item.item_id}`).toBe(item.wording)
    }
    const mistakes: Readonly<Record<string, string | undefined>> = words.mistake
    for (const mistake of MISTAKES) expect(mistakes[mistake.id] ?? '', mistake.id).not.toBe('')
    expect(Object.keys(words.mistake).sort()).toEqual(MISTAKES.map((mistake) => mistake.id).sort())
  })

  it('names a setup by its own Latin name in both languages, and "no setup" in each language’s words', () => {
    expect(setupName('SP2L@1.0', wordsFor(REVIEW_WORDS, 'fa'), SETUPS)).toBe('SP2L v1.0')
    expect(setupName('SP2L@1.0', wordsFor(REVIEW_WORDS, 'en'), SETUPS)).toBe('SP2L v1.0')
    expect(setupName('NONE', wordsFor(REVIEW_WORDS, 'en'), SETUPS)).toBe('No setup (discretionary)')
    expect(setupName('NONE', wordsFor(REVIEW_WORDS, 'fa'), SETUPS)).toBe('بدون ستاپ (به تشخیص خودم)')
  })

  it('reads SP2L v1.0’s eight items exactly as the Farsi interface always showed them — in both languages now', () => {
    expect(SETUPS[0]?.checklist.map((item) => itemLabel('SP2L@1.0', item.item_id, SETUPS))).toEqual([
      'روند M15 هم‌جهت است', 'EGAP نیست', 'داخل پنجرهٔ زمانی (09:30 تا 12:00 نیویورک)', 'بیس وجود دارد', 'اسپایک حداکثر 3 کندل',
      'کندل بریک‌اوت بیرون از بیس بسته شد', 'بدنهٔ کندل Follow-through کاملاً بیرون از بیس است', 'FVG وجود دارد',
    ])
  })

  it('names a setup he defined by its name and version, and one the list does not hold by its id — never as "no setup", never as nothing', () => {
    const mine: Setup = { ...(SETUPS[0] as Setup), id: '7f1c2f4e-6b7a-4d3e-8a91-2c5d7e9f0a1b', name: 'BLSH', version: '2', checklist: [{ item_id: '1', wording: 'خرید در کف' }] }
    const words = wordsFor(REVIEW_WORDS, 'en')
    expect(setupName(mine.id, words, [...SETUPS, mine])).toBe('BLSH v2')
    expect(setupName(mine.id, words, SETUPS)).toBe(mine.id)
    expect(setupName('NONE', words, [])).toBe('No setup (discretionary)')
    // An item is its own setup's: SP2L's item 1 and BLSH's item 1 are two lines.
    expect(itemLabel(mine.id, '1', [...SETUPS, mine])).toBe('خرید در کف')
    expect(itemLabel(mine.id, '2', [...SETUPS, mine])).toBe('2')
    expect(itemLabel(mine.id, '1', SETUPS)).toBe('1')
  })

  it('saves only the items the chosen setup has, whatever list it is given', () => {
    const answered = withAnswer({ ...NO_REVIEW, setup: 'SP2L@1.0' }, '1', 'YES')
    expect(reviewColumns(answered, SETUPS)).toMatchObject({ setup_id: 'SP2L@1.0', checklist_answers: { 1: 'YES' } })
    // Before the list is read the setup has no items to answer: the setup is kept, and no answer is sent under it.
    expect(reviewColumns(answered, [])).toMatchObject({ setup_id: 'SP2L@1.0', checklist_answers: null })
  })
})

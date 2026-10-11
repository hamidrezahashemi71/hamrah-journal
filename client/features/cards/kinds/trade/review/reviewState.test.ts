import { describe, expect, it } from 'vitest'

import { MISTAKES } from '../../../../../../shared/mistakes/index.ts'
import { SETUPS } from '../../../../../../shared/setups/index.ts'
import { wordsFor } from '../../../../../app/locale/words.ts'
import { REVIEW_WORDS } from './locale/index.ts'
import { NO_REVIEW, openingReview, reviewColumns, reviewDraft, reviewFromDraft, setupShown, withAnswer, withMistake } from './reviewState.ts'
import { itemLabel, setupName } from './setupName.ts'

/**
 * **A trade's review in the form, and the words of the two registries** (session 6). Pure.
 *
 * Red-proofs, each run against this file alone (five): a blank select saved as `'NO'`; another setup's answers saved
 * under the chosen one; an unticked mistake still saved; a draft's lists not restored; a registry item with no Farsi
 * words — each turned a case below red.
 */
describe('reviewColumns', () => {
  it('saves nothing for a review nobody answered: four nulls, never a "no"', () => {
    expect(reviewColumns(NO_REVIEW)).toEqual({ setup_id: null, checklist_answers: null, plan_adherence: null, mistake_tags: null })
    expect(reviewColumns(openingReview(undefined))).toEqual(reviewColumns(NO_REVIEW))
  })

  it('saves what he picked, the tags in the registry’s order', () => {
    const picked = withMistake(withMistake(withAnswer(withAnswer({ ...NO_REVIEW, setup: 'SP2L@1.0', adherence: 'PARTLY' }, '3', 'NO'), '1', 'YES'), 'MOVED_STOP', true), 'CHASED', true)
    expect(reviewColumns(picked)).toEqual({
      setup_id: 'SP2L@1.0', checklist_answers: { 1: 'YES', 3: 'NO' }, plan_adherence: 'PARTLY', mistake_tags: ['CHASED', 'MOVED_STOP'],
    })
  })

  it('un-answers an item set back to blank, and unticks a mistake', () => {
    const answered = withMistake(withAnswer({ ...NO_REVIEW, setup: 'SP2L@1.0' }, '1', 'YES'), 'CHASED', true)
    expect(reviewColumns(withMistake(withAnswer(answered, '1', ''), 'CHASED', false))).toMatchObject({ checklist_answers: null, mistake_tags: null })
  })

  it('keeps the answers in the form when the setup changes, saves none under a setup that has no such item, and brings them back', () => {
    const answered = withAnswer({ ...NO_REVIEW, setup: 'SP2L@1.0' }, '1', 'YES')
    const elsewhere = { ...answered, setup: 'NONE' }
    expect(elsewhere.answers).toEqual({ 1: 'YES' })
    expect(reviewColumns(elsewhere)).toMatchObject({ setup_id: 'NONE', checklist_answers: null })
    expect(reviewColumns({ ...elsewhere, setup: '' })).toMatchObject({ setup_id: null, checklist_answers: null })
    expect(reviewColumns({ ...elsewhere, setup: 'SP2L@1.0' })).toMatchObject({ checklist_answers: { 1: 'YES' } })
  })

  it('opens an existing card with exactly what it holds', () => {
    const card = { setup_id: 'SP2L@1.0', checklist_answers: { 2: 'NO' }, plan_adherence: 'YES', mistake_tags: ['OVERSIZED'] } as const
    expect(reviewColumns(openingReview({ ...card, checklist_answers: { ...card.checklist_answers }, mistake_tags: [...card.mistake_tags] }))).toEqual(card)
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

describe('the registries’ words', () => {
  it.each(['en', 'fa'] as const)('has words in %s for every setup, every checklist item and every mistake', (language) => {
    const words = wordsFor(REVIEW_WORDS, language)
    for (const setup of SETUPS) {
      expect(setupName(setup.id, words)).not.toBe('')
      for (const item of setup.checklist) expect(itemLabel(setup.id, item, words), `${setup.id} item ${item}`).not.toBe(item)
    }
    const mistakes: Readonly<Record<string, string | undefined>> = words.mistake
    for (const mistake of MISTAKES) expect(mistakes[mistake.id] ?? '', mistake.id).not.toBe('')
    expect(Object.keys(words.mistake).sort()).toEqual(MISTAKES.map((mistake) => mistake.id).sort())
  })

  it('names a setup by its own Latin name in both languages, and "no setup" in each language’s words', () => {
    expect(setupName('SP2L@1.0', wordsFor(REVIEW_WORDS, 'fa'))).toBe('SP2L v1.0')
    expect(setupName('NONE', wordsFor(REVIEW_WORDS, 'en'))).toBe('No setup (discretionary)')
    expect(setupName('NONE', wordsFor(REVIEW_WORDS, 'fa'))).toBe('بدون ستاپ (به تشخیص خودم)')
  })
})

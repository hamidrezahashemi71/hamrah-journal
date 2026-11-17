import { describe, expect, it } from 'vitest'

import { ENTRY_TYPES } from '../../../shared/schemas/entry-type.ts'
import { firstTouchRow } from './firstTouch.ts'

/**
 * **His «تاچ اول» warning in the plan form** (GREEN-3 A; UX-10A item 4, D-1015). Red-proofs, against this file alone: the
 * row given the brief's text instead of his setting; raised for every entry type.
 */
const WORDS = { firstTouch: (text: string) => `⚠ ${text}` }

describe('the first-touch row', () => {
  it('warns a FIRST_TOUCH entry in the words of his setting', () => {
    expect(firstTouchRow('FIRST_TOUCH', 'تاچ اول — زیر 0.5R، صبر کن', WORDS)).toEqual({ key: 'FIRST_TOUCH', text: '⚠ تاچ اول — زیر 0.5R، صبر کن' })
  })

  it('says nothing for any other entry, for none chosen, or while his words are not read', () => {
    for (const type of ENTRY_TYPES.filter((one) => one !== 'FIRST_TOUCH')) expect(firstTouchRow(type, 'x', WORDS)).toBeNull()
    expect(firstTouchRow(null, 'x', WORDS)).toBeNull()
    expect(firstTouchRow('FIRST_TOUCH', null, WORDS)).toBeNull()
  })
})

import { describe, expect, it } from 'vitest'

import { CardRowSchema } from '../schemas/card.ts'
import { TRACKED_FIELDS, UNTRACKED_FIELDS } from './fields.ts'

/**
 * **Every column of a card is watched or not, on purpose** (FIELD-1E, D-603; scope-warden's redirect): a column a later
 * migration adds is in neither list until someone decides, and this fails until they do — so a new field cannot slip
 * past the history unnoticed.
 */
describe('the watched fields', () => {
  const columns = Object.keys(CardRowSchema.shape).sort()

  it('name every column of a card exactly once, in one list or the other', () => {
    expect([...TRACKED_FIELDS, ...UNTRACKED_FIELDS].sort()).toEqual(columns)
    expect(new Set([...TRACKED_FIELDS, ...UNTRACKED_FIELDS]).size).toBe(TRACKED_FIELDS.length + UNTRACKED_FIELDS.length)
  })
})

import { describe, expect, it } from 'vitest'

import { UpdateAccountInputSchema } from './account.ts'
import { UpdateCardInputSchema } from './card-input.ts'

/**
 * **A patch parses to what was sent, and nothing else** (D-139).
 *
 * Zod 4 applies a field's `.default()` even inside `.partial()`. An update schema built from a row or
 * create schema that carries defaults therefore fills in every defaulted key the patch did not name —
 * and the repository merges that over the stored row. On accounts that reset `currency` to USD; on cards
 * (found by `data-integrity-reviewer`, 11e) a `PATCH { day }` would have written null into every position
 * column of a plan or a trade. The only caller today sends a whole payload, which is why nothing broke.
 */
describe('update schemas', () => {
  it('a card patch naming only the body is only the body', () => {
    expect(UpdateCardInputSchema.parse({ body: 'moved to the next day' })).toEqual({ body: 'moved to the next day' })
  })

  it('a card patch still carries an explicit null it was sent', () => {
    expect(UpdateCardInputSchema.parse({ symbol: null })).toEqual({ symbol: null })
  })

  it('an account patch naming only the name is only the name', () => {
    expect(UpdateAccountInputSchema.parse({ name: 'Renamed' })).toEqual({ name: 'Renamed' })
  })
})

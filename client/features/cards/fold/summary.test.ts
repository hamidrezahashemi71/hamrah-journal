import { describe, expect, it } from 'vitest'

import { CARD_KIND_IDS } from '../../../../shared/card-kinds/types.ts'
import { getCardKindUi } from '../kinds/index.ts'
import { firstLineOf } from './CardSummary.tsx'

/**
 * **Every kind says what a folded card keeps** (14c §3). `CardKindUi.Summary` is required by type already; this
 * catches a registration that is not a component, which would fold a card into a blank row — in a new file, so
 * `registry.test.ts` stays as it was.
 */
describe('the line a folded card keeps', () => {
  it.each([...CARD_KIND_IDS])('%s registers one', (id) => {
    expect(typeof getCardKindUi(id).Summary, `${id}'s Summary is not a component`).toBe('function')
  })
})

describe('the first line of the prose', () => {
  it('is the first line, not the whole body', () => {
    expect(firstLineOf('London rejected 4400\nwaiting for NY')).toBe('London rejected 4400')
  })

  it('skips blank lines before it and trims it', () => {
    expect(firstLineOf('\n   \n  نقدینگی زیر کف  \nsecond')).toBe('نقدینگی زیر کف')
  })

  it('is nothing for a body with nothing in it', () => {
    expect(firstLineOf('')).toBeNull()
    expect(firstLineOf(' \n\t\n')).toBeNull()
  })

  it('keeps a long line whole — the ellipsis is the stylesheet’s, so no character is invented here', () => {
    const long = 'x'.repeat(500)
    expect(firstLineOf(long)).toBe(long)
  })
})

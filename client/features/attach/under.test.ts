import { describe, expect, it } from 'vitest'

import { journalMenuOn } from './under.ts'

/** UX-12 item 7 (D-1115). Red-proofs, each against this file alone: Shift ignored; a selection ignored; the own ground ignored. */
describe('journalMenuOn', () => {
  it('is the journal’s on the card’s ground, and the browser’s wherever it matters', () => {
    expect(journalMenuOn({ shift: false, selection: false, own: false })).toBe(true)
    expect(journalMenuOn({ shift: true, selection: false, own: false })).toBe(false)
    expect(journalMenuOn({ shift: false, selection: true, own: false })).toBe(false)
    expect(journalMenuOn({ shift: false, selection: false, own: true })).toBe(false)
  })
})

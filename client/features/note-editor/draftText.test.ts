import { describe, expect, it } from 'vitest'

import type { NoteText } from './doc.ts'
import { basedOn, restoredText } from './draftText.ts'

/**
 * **A draft never undoes what was set elsewhere since** (NOTE-1A, `data-integrity-reviewer`'s M1). Red-proof, against this
 * file alone: the `based` check dropped (the read-screen case red — the draft's old marks win).
 */
const card: NoteText = { body: 'Higher low here.', body_marks: [{ start: 0, end: 6, tone: 'rust' }], body_blocks: [{ line: 0, block: 'heading' }] }
const spell = (one: NoteText) => ({ body: one.body, body_marks: JSON.stringify(one.body_marks), body_blocks: JSON.stringify(one.body_blocks) })

describe('restoredText', () => {
  it('restores the draft as he left it, marks and paragraphs too, when it was written over the card as it is', () => {
    const draft: NoteText = { body: 'Higher low here. More.', body_marks: [{ start: 0, end: 6, bold: true }], body_blocks: null }
    expect(restoredText({ ...spell(draft), based: basedOn(card) }, card)).toEqual(draft)
  })

  it('keeps his words but takes the card’s marks and paragraphs, moved onto them, when the read screen changed them since', () => {
    const before: NoteText = { ...card, body_marks: null }
    const draft: NoteText = { body: 'A higher low here.', body_marks: [{ start: 0, end: 1, bold: true }], body_blocks: null }
    expect(restoredText({ ...spell(draft), based: basedOn(before) }, card)).toEqual({
      body: 'A higher low here.', body_marks: [{ start: 3, end: 8, tone: 'rust' }], body_blocks: [{ line: 0, block: 'heading' }],
    })
  })

  it('reads a draft from before the editor — words alone — over the card’s marks, never as none', () => {
    expect(restoredText({ body: 'Higher low here!' }, card)).toEqual({ ...card, body: 'Higher low here!', body_marks: [{ start: 0, end: 6, tone: 'rust' }] })
  })

  it('takes the card’s, moved onto the draft’s words, when the draft’s own do not fit them', () => {
    expect(restoredText({ body: 'Hi', body_marks: '[{"start":0,"end":40,"bold":true}]', body_blocks: 'null', based: basedOn(card) }, card).body_marks)
      .toEqual([{ start: 0, end: 2, tone: 'rust' }])
  })
})

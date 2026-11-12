import { EditorState, TextSelection, type Command } from 'prosemirror-state'
import { describe, expect, it } from 'vitest'

import { allBold, applyChange, backspace, enterKeeping, setBlock, setDirection, splitNewlines, toggleBold } from './commands.ts'
import { bodyOffset, docOf, textOf, type NoteText } from './doc.ts'

/**
 * **The editor's presses, on documents, with no view** (NOTE-1A; D-034). Each case builds a note, selects in it by body
 * offsets, presses, and reads the stored text back. Red-proofs, each against this file alone: the toggle-off dropped from
 * `setAttr` (the second-press case red); the line breaks left out of `applyChange` (the across-lines case red); Enter
 * keeping a heading (the Enter case red).
 */
const plain = (body: string, blocks: NoteText['body_blocks'] = null): NoteText => ({ body, body_marks: null, body_blocks: blocks })

/** A document position for a body offset — the inverse of `bodyOffset`, by search. */
function at(state: EditorState, offset: number): number {
  for (let pos = 1; pos <= state.doc.content.size; pos += 1) if (bodyOffset(state.doc, pos) === offset && state.doc.resolve(pos).parent.isTextblock) return pos
  throw new Error(`no position for body offset ${String(offset)}`)
}

function press(text: NoteText, start: number, end: number, ...commands: Command[]): NoteText {
  let state = EditorState.create({ doc: docOf(text) })
  state = state.apply(state.tr.setSelection(TextSelection.create(state.doc, at(state, start), at(state, end))))
  for (const command of commands) {
    const ran = command(state, (tr) => { state = state.apply(tr) })
    expect(ran).toBe(true)
  }
  return textOf(state.doc)
}

describe('blocks and directions', () => {
  it('sets a block on every paragraph the selection touches, and a second press takes it off', () => {
    const text = plain('Plan\nOR-L\nPDL')
    expect(press(text, 6, 12, setBlock('bullet')).body_blocks).toEqual([{ line: 1, block: 'bullet' }, { line: 2, block: 'bullet' }])
    expect(press(text, 6, 12, setBlock('bullet'), setBlock('bullet')).body_blocks).toBeNull()
    expect(press(text, 0, 0, setBlock('heading'), setDirection('ltr')).body_blocks).toEqual([{ line: 0, block: 'heading', dir: 'ltr' }])
    expect(press(text, 0, 0, setBlock('heading'), setBlock('quote')).body_blocks).toEqual([{ line: 0, block: 'quote' }])
  })

  it('sets RTL and LTR on different paragraphs of one note, and never changes a character', () => {
    const text = plain('خط فارسی\nEnglish line')
    const after = press(press(text, 0, 0, setDirection('rtl')), 10, 10, setDirection('ltr'))
    expect(after).toEqual({ body: 'خط فارسی\nEnglish line', body_marks: null, body_blocks: [{ line: 0, dir: 'rtl' }, { line: 1, dir: 'ltr' }] })
  })
})

describe('READ-1’s bar, in the editor', () => {
  it('marks the selected words as the read screen would — one mark over two lines', () => {
    expect(press(plain('Higher low\nhere'), 7, 15, applyChange({ bold: true })).body_marks).toEqual([{ start: 7, end: 15, bold: true }])
    expect(press(plain('Higher low'), 0, 6, applyChange({ tone: 'rust' }), applyChange({ size: 'large' })).body_marks).toEqual([{ start: 0, end: 6, size: 'large', tone: 'rust' }])
    expect(press({ body: 'Higher', body_marks: [{ start: 0, end: 6, tone: 'rust', bold: true }], body_blocks: null }, 0, 6, applyChange({ tone: 'none' })).body_marks).toEqual([{ start: 0, end: 6, bold: true }])
  })

  it('Ctrl+B takes bold off words that are all bold, and puts it on otherwise', () => {
    const bold: NoteText = { body: 'ab cd', body_marks: [{ start: 0, end: 2, bold: true }], body_blocks: null }
    expect(press(bold, 0, 2, toggleBold).body_marks).toBeNull()
    expect(press(bold, 0, 5, toggleBold).body_marks).toEqual([{ start: 0, end: 5, bold: true }])
    let state = EditorState.create({ doc: docOf(bold) })
    state = state.apply(state.tr.setSelection(TextSelection.create(state.doc, at(state, 0), at(state, 2))))
    expect(allBold(state)).toBe(true)
  })
})

describe('Enter and Backspace', () => {
  const run = (text: NoteText, offset: number, command: Command): NoteText => press(text, offset, offset, command)

  it('Enter keeps a list going, ends it on an empty line, and ends a heading at its line', () => {
    expect(run(plain('one', [{ line: 0, block: 'bullet' }]), 3, enterKeeping)).toEqual(plain('one\n', [{ line: 0, block: 'bullet' }, { line: 1, block: 'bullet' }]))
    expect(run(plain('one\n', [{ line: 0, block: 'bullet' }, { line: 1, block: 'bullet' }]), 4, enterKeeping)).toEqual(plain('one\n', [{ line: 0, block: 'bullet' }]))
    expect(run(plain('Title', [{ line: 0, block: 'heading', dir: 'ltr' }]), 5, enterKeeping)).toEqual(plain('Title\n', [{ line: 0, block: 'heading', dir: 'ltr' }, { line: 1, dir: 'ltr' }]))
  })

  it('Enter inside a line splits it, and the old line break keeps its style on the second half', () => {
    const across: NoteText = { body: 'ab\ncd', body_marks: [{ start: 1, end: 4, bold: true }], body_blocks: null }
    expect(run(across, 1, enterKeeping)).toEqual({ body: 'a\nb\ncd', body_marks: [{ start: 2, end: 5, bold: true }], body_blocks: null })
  })

  it('Backspace at a block’s start takes the block off first, then joins lines', () => {
    const text = plain('a\nb', [{ line: 1, block: 'quote' }])
    expect(run(text, 2, backspace)).toEqual(plain('a\nb'))
    expect(press(text, 2, 2, backspace, backspace)).toEqual(plain('ab'))
  })
})

describe('splitNewlines — a line break inside a paragraph becomes one', () => {
  it('splits, keeping the paragraph’s block on both halves, and does nothing to a text with none', () => {
    let state = EditorState.create({ doc: docOf(plain('ab', [{ line: 0, block: 'quote' }])) })
    state = state.apply(state.tr.insertText('X\nY', 2))
    const tr = splitNewlines(state)
    expect(tr).not.toBeNull()
    if (tr !== null) state = state.apply(tr)
    expect(textOf(state.doc)).toEqual(plain('aX\nYb', [{ line: 0, block: 'quote' }, { line: 1, block: 'quote' }]))
    expect(splitNewlines(state)).toBeNull()
  })
})

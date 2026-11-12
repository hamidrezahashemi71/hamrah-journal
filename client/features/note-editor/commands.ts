import { chainCommands, deleteSelection, joinBackward, selectNodeBackward, splitBlockAs } from 'prosemirror-commands'
import type { Node } from 'prosemirror-model'
import { Plugin, type Command, type EditorState, type Transaction } from 'prosemirror-state'

import type { BlockName, Direction } from '../../../shared/text-blocks/blocks.ts'
import { applyMark, type MarkChange, type Style } from '../../../shared/text-marks/marks.ts'
import { noteSchema } from './schema.ts'

/**
 * **What a press in the #note editor does** (NOTE-1A, D-964) — ProseMirror commands, run in Node by the tests with no view
 * (D-034). The block and direction buttons set the paragraphs the selection touches, and a second press on paragraphs
 * that all have it takes it off; READ-1's bar (size, colour, bold) acts on the selected words, and on the line breaks
 * inside the selection, as it does on the read screen (one mark over two lines); Enter keeps a list, a quote or a code
 * run going and ends it on an empty line; Backspace at a block's start takes the block off before it joins lines.
 */
const GATHERING: ReadonlySet<string> = new Set(['bullet', 'number', 'quote', 'code'])

interface Placed { readonly node: Node; readonly pos: number }

/** The paragraphs the selection touches, each with where it starts. */
export function selectedParagraphs(state: EditorState): Placed[] {
  const found: Placed[] = []
  state.doc.nodesBetween(state.selection.from, state.selection.to, (node, pos) => {
    if (node.type.name !== 'paragraph') return true
    found.push({ node, pos })
    return false
  })
  return found
}

function setAttr(name: 'block' | 'dir', value: BlockName | Direction): Command {
  return (state, dispatch) => {
    const paragraphs = selectedParagraphs(state)
    if (paragraphs.length === 0) return false
    const off = paragraphs.every(({ node }) => node.attrs[name] === value)
    if (dispatch !== undefined) {
      const tr = state.tr
      for (const { node, pos } of paragraphs) tr.setNodeMarkup(pos, undefined, { ...node.attrs, [name]: off ? null : value })
      dispatch(tr.scrollIntoView())
    }
    return true
  }
}

/** A heading, a list line, a quote, a code line — or, pressed again on paragraphs that all are, a plain line. */
export const setBlock = (block: BlockName): Command => setAttr('block', block)
/** Right to left or left to right — or, pressed again, the text's own way. */
export const setDirection = (dir: Direction): Command => setAttr('dir', dir)

/** The style a line break keeps after a press — READ-1's own rule (`applyMark`), on that one character. */
function changedBreak(style: Style | null, change: MarkChange): Style | null {
  const [mark] = applyMark(style === null ? [] : [{ start: 0, end: 1, ...style }], { start: 0, end: 1 }, change)
  if (mark === undefined) return null
  return { ...(mark.bold === true ? { bold: true as const } : {}), ...(mark.size === undefined ? {} : { size: mark.size }), ...(mark.tone === undefined ? {} : { tone: mark.tone }) }
}

/** **READ-1's press, on the selected words** — and on the line breaks between them, so a mark over lines is one mark. */
export function applyChange(change: MarkChange): Command {
  return (state, dispatch) => {
    const { from, to, empty } = state.selection
    const { bold, size, tone } = noteSchema.marks
    if (empty || bold === undefined || size === undefined || tone === undefined) return false
    if (dispatch === undefined) return true
    const tr = state.tr
    if ('bold' in change) {
      if (change.bold) tr.addMark(from, to, bold.create())
      else tr.removeMark(from, to, bold)
    } else if ('size' in change) {
      if (change.size === 'normal') tr.removeMark(from, to, size)
      else tr.addMark(from, to, size.create({ value: change.size }))
    } else if (change.tone === 'none') tr.removeMark(from, to, tone)
    else tr.addMark(from, to, tone.create({ value: change.tone }))
    state.doc.forEach((node, offset, index) => {
      const brk = offset + node.nodeSize - 1 // the paragraph's end: where its line break stands in the body
      if (index < state.doc.childCount - 1 && brk >= from && brk < to) tr.setNodeMarkup(offset, undefined, { ...node.attrs, breakStyle: changedBreak(node.attrs.breakStyle as Style | null, change) })
    })
    dispatch(tr)
    return true
  }
}

/** Whether every selected character is bold — READ-1's bar shows bold pressed, and Ctrl+B takes it off. */
export function allBold(state: EditorState): boolean {
  const { from, to, empty } = state.selection
  const bold = noteSchema.marks.bold
  if (empty || bold === undefined) return false
  let all = true
  let any = false
  state.doc.nodesBetween(from, to, (node) => {
    if (!node.isText) return true
    any = true
    if (!bold.isInSet(node.marks)) all = false
    return false
  })
  return any && all
}

export const toggleBold: Command = (state, dispatch) => applyChange({ bold: !allBold(state) })(state, dispatch)

/**
 * **Enter** — a list, a quote or a code run goes on to the next line; a heading ends at its line; an empty list line ends
 * the list (the block comes off). The break he made is a plain one; the old break, and its style, follow the second half.
 */
export const enterKeeping: Command = (state, dispatch) => {
  const { $from, empty } = state.selection
  const node = $from.parent
  if (node.type.name !== 'paragraph') return false
  const block = node.attrs.block as BlockName | null
  if (empty && node.content.size === 0 && block !== null && GATHERING.has(block)) {
    dispatch?.(state.tr.setNodeMarkup($from.before(), undefined, { ...node.attrs, block: null }))
    return true
  }
  const paragraph = noteSchema.nodes.paragraph
  if (paragraph === undefined) return false
  const start = $from.before()
  return splitBlockAs((from) => ({ type: paragraph, attrs: { block: block !== null && GATHERING.has(block) ? block : null, dir: from.attrs.dir as Direction | null, breakStyle: from.attrs.breakStyle as Style | null } }))(
    state,
    dispatch === undefined ? undefined : (tr: Transaction) => {
      const first = tr.doc.nodeAt(start)
      if (first !== null) tr.setNodeMarkup(start, undefined, { ...first.attrs, breakStyle: null })
      dispatch(tr)
    },
  )
}

/** **Backspace at a block's start** takes the block off, as a word processor does, before it would join two lines. */
export const clearBlockAtStart: Command = (state, dispatch) => {
  const { $from, empty } = state.selection
  if (!empty || $from.parentOffset !== 0 || $from.parent.attrs.block === null) return false
  dispatch?.(state.tr.setNodeMarkup($from.before(), undefined, { ...$from.parent.attrs, block: null }))
  return true
}

export const backspace: Command = chainCommands(deleteSelection, clearBlockAtStart, joinBackward, selectNodeBackward)

/**
 * **A line break typed or pasted into a paragraph becomes a paragraph** — whatever put it there (an IME, a test's fill, a
 * drop). A paragraph IS a line of the body (`doc.ts`): a `\n` inside one would shift every line after it.
 */
export function splitNewlines(state: EditorState): Transaction | null {
  const breaks: number[] = []
  state.doc.descendants((node, pos) => {
    if (!node.isText) return true
    for (let at = node.text?.indexOf('\n') ?? -1; at !== -1; at = node.text?.indexOf('\n', at + 1) ?? -1) breaks.push(pos + at)
    return false
  })
  if (breaks.length === 0) return null
  const tr = state.tr
  for (const pos of breaks.reverse()) tr.delete(pos, pos + 1).split(pos)
  return tr
}

export const newlinesAsParagraphs = new Plugin({ appendTransaction: (_transactions, _old, state) => splitNewlines(state) })

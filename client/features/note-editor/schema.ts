import { Schema, type MarkSpec, type NodeSpec } from 'prosemirror-model'

import { BLOCKS, DIRECTIONS } from '../../../shared/text-blocks/blocks.ts'
import { MARK_SIZES, MARK_TONES } from '../../../shared/text-marks/marks.ts'

/**
 * **What the #note editor can hold — and so all it can make** (NOTE-1A, D-964): a document of paragraphs, each a line of
 * the body with its block and its direction (`shared/text-blocks`), and READ-1's three marks on the words. Nothing else
 * exists in it — no link, no image node, no list nesting, no hard break — so nothing outside SPEC §2's fence can be
 * written, and every document is a body, its marks and its paragraphs, exactly (`doc.ts`).
 *
 * `breakStyle` is the editor's own: the style of the line break after the paragraph, which his marks may cover (one
 * selection over two lines is one mark). It is not stored as itself — it goes back into the marks it came from, so a mark
 * across lines and two marks on two lines each come back as they were.
 *
 * Drawn with data attributes the editor's sheet styles (`NoteEditor.module.css`), so this file reads no CSS and runs in
 * Node — the tests build documents and run commands on them with no DOM (D-034).
 */
const paragraph: NodeSpec = {
  content: 'text*',
  marks: '_',
  attrs: { block: { default: null }, dir: { default: null }, breakStyle: { default: null } },
  toDOM: (node) => ['p', { 'data-block': node.attrs.block as string | null, dir: node.attrs.dir as string | null }, 0],
  parseDOM: [{
    tag: 'p',
    getAttrs: (dom) => ({
      block: oneOf(BLOCKS, dom.getAttribute('data-block')),
      dir: oneOf(DIRECTIONS, dom.getAttribute('dir')),
    }),
  }],
}

const valueMark = (name: string, values: readonly string[]): MarkSpec => ({
  attrs: { value: {} },
  toDOM: (mark) => ['span', { [`data-mark-${name}`]: mark.attrs.value as string }, 0],
  parseDOM: [{ tag: `span[data-mark-${name}]`, getAttrs: (dom) => {
    const value = oneOf(values, dom.getAttribute(`data-mark-${name}`))
    return value === null ? false : { value }
  } }],
})

export const noteSchema = new Schema({
  nodes: { doc: { content: 'paragraph+' }, paragraph, text: {} },
  marks: {
    bold: { toDOM: () => ['span', { 'data-mark-bold': '' }, 0], parseDOM: [{ tag: 'span[data-mark-bold]' }] },
    size: valueMark('size', MARK_SIZES),
    tone: valueMark('tone', MARK_TONES),
  },
})

function oneOf<T extends string>(values: readonly T[], value: string | null): T | null {
  return values.find((one) => one === value) ?? null
}

import { Fragment, Slice, type Mark as EditorMark, type Node } from 'prosemirror-model'

import { blocksOf, marksIn, paragraphsOf, type Block, type BlockName, type Direction } from '../../../shared/text-blocks/blocks.ts'
import { normal, segmentsOf, type Mark, type Marks, type Run, type Style } from '../../../shared/text-marks/marks.ts'
import { noteSchema } from './schema.ts'

/**
 * **A #note's stored text and the editor's document, each the other exactly** (NOTE-1A; D-964, D-965).
 *
 * `docOf` builds the document from the body, its marks and its paragraphs; `textOf` gives them back. **The round trip is
 * the identity** — every character, every space at a line's end, every blank line, the marks run for run — which is what
 * lets the editor open a note he does not edit and leave it as it was, byte for byte (the brief's item 3). The one thing
 * the document holds that is not a paragraph's own is the style of the line break after it (`breakStyle`, `schema.ts`):
 * a mark over two lines covers the break between them, two marks on two lines do not, and both come back as they were.
 */
export interface NoteText {
  readonly body: string
  readonly body_marks: Mark[] | null
  readonly body_blocks: Block[] | null
}

const styled = (style: Style): boolean => style.bold === true || style.size !== undefined || style.tone !== undefined

function editorMarks(style: Style): EditorMark[] {
  const { bold, size, tone } = noteSchema.marks
  if (bold === undefined || size === undefined || tone === undefined) throw new Error('the note schema lost a mark')
  return [
    ...(style.bold === true ? [bold.create()] : []),
    ...(style.size === undefined ? [] : [size.create({ value: style.size })]),
    ...(style.tone === undefined ? [] : [tone.create({ value: style.tone })]),
  ]
}

/** A text node's style, as a stored mark holds it — no key it does not set. */
export function styleOf(marks: readonly EditorMark[]): Style {
  const value = (name: string): string | undefined => marks.find((mark) => mark.type.name === name)?.attrs.value as string | undefined
  const size = value('size') as Style['size']
  const tone = value('tone') as Style['tone']
  return {
    ...(marks.some((mark) => mark.type.name === 'bold') ? { bold: true as const } : {}),
    ...(size === undefined ? {} : { size }),
    ...(tone === undefined ? {} : { tone }),
  }
}

/** The style of the one character at `offset` — a line break, here. */
function styleAt(marks: Marks | null, offset: number): Style {
  const mark = (marks ?? []).find((one) => one.start <= offset && offset < one.end)
  if (mark === undefined) return {}
  return { ...(mark.bold === true ? { bold: true as const } : {}), ...(mark.size === undefined ? {} : { size: mark.size }), ...(mark.tone === undefined ? {} : { tone: mark.tone }) }
}

/** The document for a stored text. */
export function docOf(text: NoteText): Node {
  const paragraphs = paragraphsOf(text.body, text.body_blocks).map((paragraph) => {
    const words = segmentsOf(paragraph.text, marksIn(text.body_marks, paragraph))
      .filter((segment) => segment.text !== '')
      .map((segment) => noteSchema.text(segment.text, editorMarks(segment.style)))
    const brk = paragraph.end < text.body.length ? styleAt(text.body_marks, paragraph.end) : {}
    return noteSchema.node('paragraph', { block: paragraph.block, dir: paragraph.dir, breakStyle: styled(brk) ? brk : null }, words)
  })
  return noteSchema.node('doc', null, paragraphs)
}

/** The stored text of a document. */
export function textOf(doc: Node): NoteText {
  const lines: string[] = []
  const shapes: { block: BlockName | null; dir: Direction | null }[] = []
  const runs: Run[] = []
  let at = 0
  doc.forEach((paragraph, _offset, index) => {
    paragraph.forEach((child) => {
      const length = child.text?.length ?? 0
      runs.push({ start: at, end: at + length, style: styleOf(child.marks) })
      at += length
    })
    lines.push(paragraph.textContent)
    shapes.push({ block: paragraph.attrs.block as BlockName | null, dir: paragraph.attrs.dir as Direction | null })
    if (index === doc.childCount - 1) return
    const brk = paragraph.attrs.breakStyle as Style | null
    if (brk !== null) runs.push({ start: at, end: at + 1, style: brk })
    at += 1
  })
  const marks = normal(runs)
  return { body: lines.join('\n'), body_marks: marks.length === 0 ? null : marks, body_blocks: blocksOf(shapes) }
}

/** **A document position as an offset in the body** — what READ-1's bar reads a selection as (`FormatBar`'s `range`). */
export function bodyOffset(doc: Node, pos: number): number {
  let body = 0
  let found = 0
  doc.forEach((paragraph, offset) => {
    const start = offset + 1
    if (pos >= start && pos <= start + paragraph.content.size) found = body + pos - start
    else if (pos > start + paragraph.content.size) found = body + paragraph.content.size
    body += paragraph.content.size + 1
  })
  return found
}

/** **Pasted text as plain paragraphs** — one per line, his line ends whatever they were; the first and last join the lines he pasted into. */
export function textSlice(text: string): Slice {
  const paragraphs = text.replace(/\r\n?/g, '\n').split('\n').map((line) => noteSchema.node('paragraph', null, line === '' ? [] : [noteSchema.text(line)]))
  return new Slice(Fragment.from(paragraphs), 1, 1)
}

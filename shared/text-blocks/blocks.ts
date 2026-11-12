import { z } from 'zod'

import type { Mark, Marks } from '../text-marks/marks.ts'

/**
 * **What a #note's paragraphs are** — a heading, a list line, a quote, a code line, and which way each reads (NOTE-1A,
 * the owner's NOTE-1 decision of 2026-11-10 and his plan-mode ruling R3 of 2026-11-12; migration 0066, D-965).
 *
 * Stored beside the text, never inside it, exactly as READ-1's marks are (D-913): `body` stays plain, so every reader of
 * it — the folded line, a reminder's first line, a copy, the history, the has-reason check — reads what he typed, and
 * only the drawers (the feed, the read screen, the editor, `day.md`) read these. A paragraph is one line of the body, the
 * text between two `\n`; an entry names its line and carries at least one attribute; the list is sorted, one entry per
 * line. A paragraph with neither is not stored, so a note he never formatted keeps `null` and renders as it always did.
 */
export const BLOCKS = ['heading', 'subheading', 'bullet', 'number', 'quote', 'code'] as const
export const DIRECTIONS = ['rtl', 'ltr'] as const
export type BlockName = (typeof BLOCKS)[number]
export type Direction = (typeof DIRECTIONS)[number]

export const BlockSchema = z
  .strictObject({
    line: z.int().nonnegative(),
    block: z.enum(BLOCKS).optional(),
    dir: z.enum(DIRECTIONS).optional(),
  })
  .refine((entry) => entry.block !== undefined || entry.dir !== undefined, { message: 'a paragraph entry carries an attribute' })

export const BlocksSchema = z.array(BlockSchema).refine((blocks) => blocks.every((entry, index) => index === 0 || (blocks[index - 1]?.line ?? -1) < entry.line), {
  message: 'paragraph entries are in order, one per line',
})

export type Block = z.infer<typeof BlockSchema>
export type Blocks = readonly Block[]

/** How many paragraphs a text has — one more than its line breaks; the empty text is one empty paragraph. */
export function lineCount(text: string): number {
  let count = 1
  for (let at = text.indexOf('\n'); at !== -1; at = text.indexOf('\n', at + 1)) count += 1
  return count
}

/** Why these entries do not fit this text — or null. Held by `CardSchema` on every write and every backup, as `marksMisfit`. */
export function blocksMisfit(text: string, blocks: Blocks | null): string | null {
  if (blocks === null) return null
  const lines = lineCount(text)
  const outside = blocks.find((entry) => entry.line >= lines)
  return outside === undefined ? null : `a paragraph entry names line ${String(outside.line)}, past the text's ${String(lines)}`
}

/** The offset each line starts at. */
function lineStarts(text: string): number[] {
  const starts = [0]
  for (let at = text.indexOf('\n'); at !== -1; at = text.indexOf('\n', at + 1)) starts.push(at + 1)
  return starts
}

const breaksIn = (text: string, from: number, to: number): number => lineCount(text.slice(from, to)) - 1

/**
 * **His paragraphs' attributes after an edit of the text by anything but the editor** (the editor sends its own) — the
 * twin of `remapMarks`. The edit is what lies between the longest common start and end of the two texts. A line that
 * starts before the edit keeps its attributes (typing inside a heading keeps it a heading); a line that starts at or after
 * the edit's end moves by the line breaks the edit added or took — unless the edit took the break before it, when it has
 * joined the line above and keeps nothing; a line that started inside the edit is gone, and a line the edit made has none.
 */
export function remapBlocks(before: string, after: string, blocks: Blocks | null): Block[] | null {
  if (blocks === null || blocks.length === 0) return null
  if (before === after) return [...blocks]
  let head = 0
  while (head < before.length && head < after.length && before.charCodeAt(head) === after.charCodeAt(head)) head += 1
  let tail = 0
  while (tail < before.length - head && tail < after.length - head && before.charCodeAt(before.length - 1 - tail) === after.charCodeAt(after.length - 1 - tail)) tail += 1
  const [oldEnd, newEnd] = [before.length - tail, after.length - tail]
  const shift = breaksIn(after, head, newEnd) - breaksIn(before, head, oldEnd)
  const starts = lineStarts(before)
  const moved = blocks.flatMap((entry) => {
    const start = starts[entry.line] ?? Number.POSITIVE_INFINITY
    if (start < head) return [entry]
    // An edit that starts at the line's start and replaces what is there ("Heading" → "A heading") keeps it the line it
    // was — unless it took the line's own break, when the line has gone (or joined the next).
    if (start === head && head < oldEnd) {
      const own = starts[entry.line + 1]
      return own !== undefined && own - 1 < oldEnd ? [] : [entry]
    }
    if (start < oldEnd) return []
    // Its own break — the `\n` before it — was before the edit, or is still there after it: it is still a line of its own.
    const now = start + (after.length - before.length)
    const own = start === 0 || now === 0 || start - 1 < head || after.charCodeAt(now - 1) === 10
    return own ? [{ ...entry, line: entry.line + shift }] : []
  })
  return moved.length === 0 ? null : moved
}

/** One paragraph of a text: where it lies in the body, and its attributes. */
export interface Paragraph {
  readonly line: number
  readonly start: number
  readonly end: number
  readonly text: string
  readonly block: BlockName | null
  readonly dir: Direction | null
}

/** **The one walk** the feed, the read screen, the editor and `day.md` all take: the body's lines, each with its entry. */
export function paragraphsOf(text: string, blocks: Blocks | null): Paragraph[] {
  const byLine = new Map((blocks ?? []).map((entry) => [entry.line, entry]))
  let start = 0
  return text.split('\n').map((line, index) => {
    const entry = byLine.get(index)
    const paragraph = { line: index, start, end: start + line.length, text: line, block: entry?.block ?? null, dir: entry?.dir ?? null }
    start += line.length + 1
    return paragraph
  })
}

/** His marks on one paragraph, its offsets from the paragraph's start — what a drawer of that paragraph alone draws. */
export function marksIn(marks: Marks | null, paragraph: Pick<Paragraph, 'start' | 'end'>): Mark[] | null {
  const inside = (marks ?? []).flatMap((mark) =>
    mark.end <= paragraph.start || mark.start >= paragraph.end
      ? []
      : [{ ...mark, start: Math.max(mark.start, paragraph.start) - paragraph.start, end: Math.min(mark.end, paragraph.end) - paragraph.start }])
  return inside.length === 0 ? null : inside
}

/** The blocks that gather their neighbours: consecutive list lines are one list, quote lines one quote, code lines one block. */
const GATHERED: ReadonlySet<BlockName> = new Set(['bullet', 'number', 'quote', 'code'])

export interface ParagraphGroup {
  readonly block: BlockName | null
  readonly paragraphs: readonly Paragraph[]
}

/** The paragraphs as the drawers lay them out: a run of the same gathering block together, every other paragraph alone. */
export function groupsOf(paragraphs: readonly Paragraph[]): ParagraphGroup[] {
  const groups: { block: BlockName | null; paragraphs: Paragraph[] }[] = []
  for (const paragraph of paragraphs) {
    const last = groups.at(-1)
    if (last !== undefined && paragraph.block !== null && GATHERED.has(paragraph.block) && last.block === paragraph.block) last.paragraphs.push(paragraph)
    else groups.push({ block: paragraph.block, paragraphs: [paragraph] })
  }
  return groups
}

/** The stored shape of what the drawers and the editor hold: entries for the paragraphs that carry an attribute, or null. */
export function blocksOf(paragraphs: readonly { readonly block: BlockName | null; readonly dir: Direction | null }[]): Block[] | null {
  const entries = paragraphs.flatMap((paragraph, line) =>
    paragraph.block === null && paragraph.dir === null
      ? []
      : [{ line, ...(paragraph.block === null ? {} : { block: paragraph.block }), ...(paragraph.dir === null ? {} : { dir: paragraph.dir }) }])
  return entries.length === 0 ? null : entries
}

/** A letter of a right-to-left script — Hebrew, Arabic (Persian with it), Syriac, Thaana, N'Ko and their presentation forms. */
const RTL_LETTER = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFC]/u
const LETTER = /\p{L}/u

/**
 * **The way a whole text reads when nothing says otherwise** — its first strong letter, what the feed's one `<p dir="auto">`
 * has always resolved. A paragraph with no direction of its own takes this one, so a note looks the same in the editor, the
 * feed and the read screen whether or not he ever set a direction. Null: no letter at all (`dir="auto"` is then the answer).
 */
export function textDirection(text: string): Direction | null {
  for (const char of text) {
    if (RTL_LETTER.test(char)) return 'rtl'
    if (LETTER.test(char)) return 'ltr'
  }
  return null
}

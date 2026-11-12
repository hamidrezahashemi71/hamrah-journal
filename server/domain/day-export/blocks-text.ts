import { groupsOf, marksIn, paragraphsOf, type BlockName, type Blocks, type ParagraphGroup } from '../../../shared/text-blocks/blocks.ts'
import type { Marks } from '../../../shared/text-marks/marks.ts'
import { markedText } from './marks-text.ts'

/**
 * **A #note's text in `day.md` with its paragraphs said in Markdown** (NOTE-1A, D-965) — so the file, and an AI reading it,
 * sees his headings, lists, quotes and code as such. A card with none is written exactly as before (`markedText`, byte for
 * byte — C6). Under the card's own `###`: a heading `####`, a subheading `#####`; a list line `- ` or `1. `; a quote `> `;
 * a code run fenced with three backticks, its words as typed and no marks inside; every other line verbatim. A blank line
 * stands between two runs of different shape, so a plain line is never read as the list or quote above it. The direction
 * of a paragraph is not written: Markdown has no word for it, and its words read the same either way.
 */
export function blockedText(text: string, marks: Marks | null, blocks: Blocks | null): string {
  if (blocks === null) return markedText(text, marks)
  const lines: string[] = []
  let previous: BlockName | null | undefined
  for (const group of groupsOf(paragraphsOf(text, blocks))) {
    const plainBlank = group.block === null && group.paragraphs[0]?.text === ''
    const shapeChanged = previous !== undefined && (group.block !== null || previous !== null)
    if (shapeChanged && !plainBlank && lines.at(-1) !== '') lines.push('')
    lines.push(...groupLines(group, marks))
    previous = group.block
  }
  return lines.join('\n')
}

const LEAD: Partial<Record<BlockName, string>> = { heading: '#### ', subheading: '##### ', bullet: '- ', quote: '> ' }

function groupLines(group: ParagraphGroup, marks: Marks | null): string[] {
  if (group.block === 'code') return ['```', ...group.paragraphs.map((paragraph) => paragraph.text), '```']
  return group.paragraphs.map((paragraph, index) => {
    const words = markedText(paragraph.text, marksIn(marks, paragraph))
    if (group.block === null) return words
    if (words.trim() === '') return group.block === 'quote' ? '>' : ''
    const lead = group.block === 'number' ? `${String(index + 1)}. ` : (LEAD[group.block] ?? '')
    return `${lead}${words}`
  })
}

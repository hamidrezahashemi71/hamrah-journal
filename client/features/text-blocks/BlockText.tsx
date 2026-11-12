import type { ReactNode, Ref } from 'react'

import { groupsOf, marksIn, paragraphsOf, textDirection, type Blocks, type Paragraph, type ParagraphGroup } from '../../../shared/text-blocks/blocks.ts'
import type { Marks } from '../../../shared/text-marks/marks.ts'
import { MarkedText } from '../text-marks/MarkedText.tsx'
import styles from './BlockText.module.css'

/**
 * **A card's text as it is drawn — the feed's and the read screen's** (READ-1, NOTE-1A; D-914, D-965).
 *
 * With no paragraph attributes — every card but a #note he formatted in the editor — it is the one `<p dir="auto">` with
 * his marks it has always been, markup unchanged. With them, each paragraph is its element: a heading, a list's line, a
 * quote's, a code line; each with its own direction or the text's own (`textDirection`, what the `<p dir="auto">` gave),
 * so a note reads the same wherever it is drawn. **No character is added or lost**: the line break after a paragraph is
 * kept as a hidden text node, so the box's text IS the body, offset for offset — what the read screen's selection reads
 * its marks' offsets from (`read-screen/selection.ts`). A list's bullet or number is the list's own marker, never text.
 */
interface BlockTextProps {
  text: string
  marks: Marks | null
  blocks: Blocks | null
  className: string
  /** The box the read screen measures a selection in. */
  box?: Ref<HTMLElement>
  /** Which of the two drawers, for the specs' and the tests' locators. */
  where: 'feed' | 'read'
}

export function BlockText({ text, marks, blocks, className, box, where }: BlockTextProps) {
  const tag = where === 'feed' ? { 'data-prose': true } : { 'data-read-text': true }
  if (blocks === null) {
    return (
      <p ref={box as Ref<HTMLParagraphElement> | undefined} className={className} dir="auto" {...tag}>
        <MarkedText text={text} marks={marks} />
      </p>
    )
  }
  const paragraphs = paragraphsOf(text, blocks)
  const last = paragraphs.length - 1
  const words = (paragraph: Paragraph): ReactNode => (
    <>
      <MarkedText text={paragraph.text} marks={marksIn(marks, paragraph)} />
      {paragraph.line < last && <span className={styles.break}>{'\n'}</span>}
    </>
  )
  return (
    <div ref={box as Ref<HTMLDivElement> | undefined} className={`${className} ${styles.blocks}`} dir={textDirection(text) ?? 'auto'} data-blocks {...tag}>
      {groupsOf(paragraphs).map((group) => <Group key={group.paragraphs[0]?.line} group={group} words={words} />)}
    </div>
  )
}

/** One run of paragraphs of the same shape, as its element. */
function Group({ group, words }: { group: ParagraphGroup; words: (paragraph: Paragraph) => ReactNode }) {
  const dir = (paragraph: Paragraph): string | undefined => paragraph.dir ?? undefined
  const lines = (Line: 'li' | 'p' | 'code', className?: string) =>
    group.paragraphs.map((paragraph) => <Line key={paragraph.line} className={className} dir={dir(paragraph)} data-line={paragraph.line}>{words(paragraph)}</Line>)
  const one = group.paragraphs[0]
  if (one === undefined) return null
  if (group.block === 'heading') return <h3 className={styles.heading} dir={dir(one)} data-line={one.line}>{words(one)}</h3>
  if (group.block === 'subheading') return <h4 className={styles.subheading} dir={dir(one)} data-line={one.line}>{words(one)}</h4>
  if (group.block === 'bullet') return <ul className={styles.list}>{lines('li')}</ul>
  if (group.block === 'number') return <ol className={styles.list}>{lines('li')}</ol>
  if (group.block === 'quote') return <blockquote className={styles.quote}>{lines('p', styles.line)}</blockquote>
  if (group.block === 'code') return <pre className={styles.code}>{lines('code', styles.codeLine)}</pre>
  return <p className={styles.line} dir={dir(one)} data-line={one.line}>{words(one)}</p>
}

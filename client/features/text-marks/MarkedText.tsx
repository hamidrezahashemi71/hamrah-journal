import { use } from 'react'

import { segmentsOf, type Marks, type Style } from '../../../shared/text-marks/marks.ts'
import { linkedSegmentsOf, pictureRefsIn } from '../../../shared/text-marks/picture-refs.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { TEXT_MARKS_WORDS } from './locale/index.ts'
import styles from './MarkedText.module.css'
import { PICTURE_WORDS, PictureLinksContext } from './pictureLinks.ts'

/**
 * **A card's text with his marks on it** (READ-1, ruling (a): "visible in the feed") — the text itself as plain text
 * nodes, each marked run in one `<span>` carrying its style's classes. Characters are never added or changed, so the
 * text a selection reads is the stored text, offset for offset (`read-screen/selection.ts`). `text` may be a prefix of
 * the body (an #analysis draws its words and not its scenario's block); the marks are clipped to it.
 *
 * **«عکس N» is a link where the pictures are offered** (UX-12 item 5, D-1113) — the read screen's provider; with none, every
 * other drawer's markup is what it always was, byte for byte.
 */
export function MarkedText({ text, marks }: { text: string; marks: Marks | null }) {
  const links = use(PictureLinksContext)
  if (links === null) return <Runs runs={segmentsOf(text, marks)} />
  return (
    <>
      {linkedSegmentsOf(text, marks, pictureRefsIn(text, PICTURE_WORDS, links.count)).map(({ n, runs }, index) => (
        n === null ? <Runs key={index} runs={runs} /> : <PictureLink key={index} n={n} runs={runs} go={links.go} />
      ))}
    </>
  )
}

function Runs({ runs }: { runs: readonly { readonly text: string; readonly style: Style }[] }) {
  return (
    <>
      {runs.map(({ text: run, style }, index) => {
        const classes = [style.bold === true ? styles.bold : null, style.size === undefined ? null : styles[style.size], style.tone === undefined ? null : styles[style.tone]]
          .filter((name) => name !== null && name !== undefined)
        return classes.length === 0 ? run : <span key={index} className={classes.join(' ')} data-mark>{run}</span>
      })}
    </>
  )
}

/** The reference's own characters, pressed: the page goes to that picture. A button — Tab reaches it, Enter presses it. */
function PictureLink({ n, runs, go }: { n: number; runs: Parameters<typeof Runs>[0]['runs']; go: (n: number) => void }) {
  const words = useWords(TEXT_MARKS_WORDS)
  return (
    <button type="button" className={styles.link} aria-label={words.goToPicture(n)} data-picture-ref={n} onClick={() => { go(n) }}>
      <Runs runs={runs} />
    </button>
  )
}

import { segmentsOf, type Marks } from '../../../shared/text-marks/marks.ts'
import styles from './MarkedText.module.css'

/**
 * **A card's text with his marks on it** (READ-1, ruling (a): "visible in the feed") — the text itself as plain text
 * nodes, each marked run in one `<span>` carrying its style's classes. Characters are never added or changed, so the
 * text a selection reads is the stored text, offset for offset (`read-screen/selection.ts`). `text` may be a prefix of
 * the body (an #analysis draws its words and not its scenario's block); the marks are clipped to it.
 */
export function MarkedText({ text, marks }: { text: string; marks: Marks | null }) {
  return (
    <>
      {segmentsOf(text, marks).map(({ text: run, style }, index) => {
        const classes = [style.bold === true ? styles.bold : null, style.size === undefined ? null : styles[style.size], style.tone === undefined ? null : styles[style.tone]]
          .filter((name) => name !== null && name !== undefined)
        return classes.length === 0 ? run : <span key={index} className={classes.join(' ')} data-mark>{run}</span>
      })}
    </>
  )
}

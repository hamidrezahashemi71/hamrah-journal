import type { MouseEvent } from 'react'

import { allBold, MARK_TONES, type MarkChange, type Marks } from '../../../shared/text-marks/marks.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Button } from '../../design/index.ts'
import { READ_WORDS } from './locale/index.ts'
import styles from './FormatBar.module.css'

/**
 * **The read screen's formatting bar** (READ-1, the brief's item 2: "ONE row, at most TWO … size, color and boldness
 * (select text → apply). Nothing else; no full editor chrome") — docked at the dialog's foot. Each control acts on the
 * words he selected in the text; with none selected the bar says so and does nothing. A press never takes the selection
 * away (its `mousedown` is held), so he can set a size and a colour on the same words in two presses.
 */
const keepSelection = (event: MouseEvent): void => { event.preventDefault() }

export function FormatBar({ marks, range, onApply }: {
  marks: Marks
  range: { readonly start: number; readonly end: number } | null
  onApply: (change: MarkChange) => void
}) {
  const words = useWords(READ_WORDS)
  const off = range === null
  const bold = range !== null && allBold(marks, range)
  const press = (change: MarkChange) => () => { if (!off) onApply(change) }
  return (
    <div className={styles.bar} role="toolbar" aria-label={words.bar} data-format-bar>
      <span className={styles.group} role="group" aria-label={words.size}>
        {(['small', 'normal', 'large'] as const).map((size) => (
          <Button key={size} variant="ghost" size="sm" disabled={off} onMouseDown={keepSelection} onClick={press({ size })} data-mark-size={size}>
            {words[size]}
          </Button>
        ))}
      </span>
      <span className={styles.group} role="group" aria-label={words.tone}>
        {[...MARK_TONES, 'none' as const].map((tone) => (
          <Button key={tone} variant="ghost" size="sm" disabled={off} onMouseDown={keepSelection} onClick={press({ tone })} data-mark-tone={tone}>
            <span className={tone === 'none' ? undefined : styles[tone]}>{words[tone]}</span>
          </Button>
        ))}
      </span>
      <Button variant="ghost" size="sm" disabled={off} aria-pressed={bold} onMouseDown={keepSelection} onClick={press({ bold: !bold })} data-mark-bold>
        <span className={styles.bold}>{words.bold}</span>
      </Button>
      {off && <span className={styles.hint}>{words.select}</span>}
    </div>
  )
}

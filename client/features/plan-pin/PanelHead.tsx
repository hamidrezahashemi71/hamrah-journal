import { useWords } from '../../app/locale/useWords.ts'
import { IconButton } from '../../design/index.ts'
import { PIN_WORDS } from './locale/index.ts'
import styles from './PlanPanel.module.css'

/** PANEL-2's one choice of the panel: whether every plan's line switches show (remembered by the caller), and its press. */
export interface PanelLinesShown {
  readonly shown: boolean
  readonly onShow: (shown: boolean) => void
}

/**
 * **The panel's head** (PIN-1; PANEL-2, D-1132): «پلن‌های باز · account», and at its end — given `lines`, only where a page
 * provides the `chart-lines` slot and the plans are shown — the one chart icon that shows or puts away every plan's line
 * switches (his Q2 = A), `aria-pressed` while shown, its hint the state.
 */
export function PanelHead({ account, lines }: { readonly account: string; readonly lines: PanelLinesShown | null }) {
  const words = useWords(PIN_WORDS)
  return (
    <header className={styles.head}>
      <h1 className={styles.heading}>
        {words.heading} <span aria-hidden="true">·</span> <bdi dir="auto">{account}</bdi>
      </h1>
      {lines !== null && (
        <IconButton
          icon="chart"
          size="mark" // the ★'s own box, so the head is no taller than its heading
          label={words.lines}
          hint={lines.shown ? words.linesShown : words.linesHidden}
          aria-pressed={lines.shown}
          data-pin-lines-shown={lines.shown ? 'shown' : 'hidden'}
          onClick={() => { lines.onShow(!lines.shown) }}
        />
      )}
    </header>
  )
}


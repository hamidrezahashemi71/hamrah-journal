import { useWords } from '../../../app/locale/useWords.ts'
import { IconButton } from '../../../design/index.ts'
import { CARDS_WORDS } from '../locale/index.ts'
import type { CardFolds } from './useCardFolds.ts'
import styles from './FoldControls.module.css'

/**
 * **Fold all and unfold all** (14c §5) — two quiet controls in the sticky header since day 17 §4, because a busy
 * day is when he reaches for them and the header is where he can always reach. Icons since UX-10A item 3 (D-1015), each
 * named by the words its text button had — a screen reader and a spec find them as before.
 *
 * The "Start folded" checkbox was removed on day 17 §5: a day opens folded, always, so there is nothing to choose.
 */
export function FoldControls({ folds }: { folds: CardFolds }) {
  const words = useWords(CARDS_WORDS).fold

  return (
    <div className={styles.row}>
      <IconButton icon="foldAll" label={words.foldAll} onClick={() => { folds.setAll(true) }} />
      {/* `data-unfold-all`: the e2e suite opens the day's cards through this control in every language (day 17 §5). */}
      <IconButton icon="unfoldAll" label={words.unfoldAll} data-unfold-all onClick={() => { folds.setAll(false) }} />
    </div>
  )
}

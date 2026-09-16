import { useWords } from '../../../app/locale/useWords.ts'
import { Button } from '../../../design/index.ts'
import { CARDS_WORDS } from '../locale/index.ts'
import type { CardFolds } from './useCardFolds.ts'
import styles from './FoldControls.module.css'

/**
 * **Fold all, unfold all, and how the day opens** (14c §5) — one quiet row above the day's cards, because a busy
 * day is when he reaches for them. The stored preference sits beside the two actions so it is found where it
 * matters; ticking it changes the next load, not the cards on screen.
 */
export function FoldControls({ folds }: { folds: CardFolds }) {
  const words = useWords(CARDS_WORDS).fold

  return (
    <div className={styles.row}>
      <label className={styles.preference}>
        <input
          type="checkbox"
          checked={folds.startFolded}
          onChange={(event) => { folds.setStartFolded(event.target.checked) }}
        />
        {words.startFolded}
      </label>
      <Button variant="ghost" size="sm" onClick={() => { folds.setAll(true) }}>
        {words.foldAll}
      </Button>
      <Button variant="ghost" size="sm" onClick={() => { folds.setAll(false) }}>
        {words.unfoldAll}
      </Button>
    </div>
  )
}

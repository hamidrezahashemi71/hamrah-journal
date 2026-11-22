import { useWords } from '../../../app/locale/useWords.ts'
import { IconButton } from '../../../design/index.ts'
import { CARDS_WORDS } from '../locale/index.ts'
import type { Density } from './folds.ts'
import type { CardFolds } from './useCardFolds.ts'
import styles from './FoldControls.module.css'

/**
 * **The day's density, one control of three** (UX-11 item 15, D-1064): «فشرده» (every card one row) · «جمع کردن همه» ·
 * «باز کردن همه» — most dense to least, in the sticky header beside the picker since day 17 §4, because a busy day is
 * when he reaches for them. One press each (DS S2); the one in force is `aria-pressed`, a fill as well as the ink. Each
 * keeps the name its text button had (UX-10A item 3, D-1015) — a screen reader and a spec find them as before.
 *
 * The "Start folded" checkbox was removed on day 17 §5: a day opens folded, always — unless «فشرده» was his last choice,
 * the one density remembered (`density.ts`).
 */
export function FoldControls({ folds }: { folds: CardFolds }) {
  const words = useWords(CARDS_WORDS).fold
  const press = (density: Density) => ({ 'aria-pressed': folds.density === density, onClick: () => { folds.setAll(density) } })

  return (
    <div className={styles.row} role="group" aria-label={words.density} data-density={folds.density}>
      <IconButton icon="compact" label={words.compact} data-density-compact {...press('compact')} />
      <IconButton icon="foldAll" label={words.foldAll} {...press('folded')} />
      {/* `data-unfold-all`: the e2e suite opens the day's cards through this control in every language (day 17 §5). */}
      <IconButton icon="unfoldAll" label={words.unfoldAll} data-unfold-all {...press('open')} />
    </div>
  )
}

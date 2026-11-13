import { useWords } from '../../app/locale/useWords.ts'
import { ChipGroup } from '../../design/index.ts'
import { useSettingsLists } from '../settings/lists.ts'
import { playChoices } from './choices.ts'
import { PLAY_WORDS } from './locale/index.ts'
import styles from './PlayChips.module.css'

/**
 * **Which play — one press** (PLAY-1A, D-992): a chip per version he still trades, and «بدون پلی». The `#plan` form's
 * play (his Q4: the one field that blocks that form's save — the form decides, this only draws) and «پایان روز»'s
 * untagged list (one press tags a trade). `value` is a setup id or `''`; pressing the pressed chip clears it, as every
 * `ChipGroup` does. `error`, when given, is said under the chips in words (law 1), never by colour alone.
 */
export function PlayChips({ name, value, onChange, error, variant = 'field' }: {
  /** `data-chips` — which list this is, for the tests and the history. */
  readonly name: string
  readonly value: string
  readonly onChange: (next: string) => void
  readonly error?: string | undefined
  /** `field`: the label drawn above the chips (a form). `bare`: none — the row it sits in already says what it is. */
  readonly variant?: 'field' | 'bare'
}) {
  const words = useWords(PLAY_WORDS)
  const { setups } = useSettingsLists()
  const chips = playChoices(setups, value === '' ? null : value).map((choice) => ({ value: choice.value, label: choice.title ?? words.none }))
  return (
    <div className={styles.row} data-play-field={name}>
      {variant === 'field' && <span className={styles.label}>{words.label}</span>}
      <ChipGroup name={name} label={words.label} value={value === '' ? null : value} onChange={(next) => { onChange(next ?? '') }} chips={chips} />
      {error !== undefined && <p className={styles.error} role="alert" data-play-error>{error}</p>}
    </div>
  )
}

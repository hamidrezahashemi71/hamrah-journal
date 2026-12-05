import { Icon } from '../../design/icons/index.ts'
import styles from './VeilEye.module.css'

/**
 * **The eye itself** — the month header's, as it is drawn there (MonthHeader.module.css): open while it offers to hide,
 * struck through while it offers to show; pressed while the money is hidden. One drawing for `VeilEye` (D-1144) and a
 * page's own `PageEye` (D-1156); `marker` names which, for the tests.
 */
export function EyeButton({ offers, label, onPress, marker }: {
  offers: 'show' | 'hide'
  label: string
  onPress: () => void
  marker: Readonly<Record<`data-${string}`, string>>
}) {
  return (
    <button type="button" className={styles.eye} aria-pressed={offers === 'show'} aria-label={label} title={label} {...marker} onClick={onPress}>
      <Icon name={offers === 'hide' ? 'showTwin' : 'hideTwin'} size="glyph" />
    </button>
  )
}

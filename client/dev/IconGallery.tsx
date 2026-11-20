import { EMOJI, ICON_NAMES, ICON_SIZES, Icon, type IconSize } from '../design/icons/index.ts'
import { Toolbar } from '../design/index.ts'
import styles from './IconGallery.module.css'

/** The sizes a drawing is shown at: the scale less `css`, which has no size of its own. */
const SIZES = (Object.keys(ICON_SIZES) as IconSize[]).filter((size) => ICON_SIZES[size] !== null)

/**
 * **The icon gallery — the development app only** (ICON-1, D-1049): every icon of the pack at each size, with its name,
 * then the emoji glyphs — so he and a session pick by eye. `#/dev/icons` exists only when the client is built for
 * development (`parseRoute`'s `dev`, from `import.meta.env.DEV`), and this page is imported lazily inside that branch,
 * so his journal's build holds neither; no sidebar item names it. The theme is flipped with the toolbar's own control.
 * Data only: every word on it is a name from the pack.
 */
export default function IconGallery() {
  return (
    <div className={styles.page} data-icon-gallery>
      <Toolbar />
      <ul className={styles.grid}>
        {ICON_NAMES.map((name) => (
          <li key={name} className={styles.cell} data-gallery-icon={name}>
            <span className={styles.sizes}>
              {SIZES.map((size) => <Icon key={size} name={name} size={size} />)}
            </span>
            <code className={styles.name} dir="ltr">{name}</code>
          </li>
        ))}
        {Object.entries(EMOJI).map(([name, glyph]) => (
          <li key={name} className={styles.cell} data-gallery-emoji={name}>
            <span className={styles.sizes} aria-hidden="true">{glyph}</span>
            <code className={styles.name} dir="ltr">{name}</code>
          </li>
        ))}
      </ul>
    </div>
  )
}

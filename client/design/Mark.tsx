import styles from './Mark.module.css'

/**
 * **The mark** — `brand/logo.svg`, drawn inline so it can follow the theme.
 *
 * The plan, intended and still open: a hollow bar. The trade, what actually happened: a filled one. That
 * is the whole journal in two rectangles, which is why the mark is these two shapes and not a monogram.
 *
 * **Inline, not `<img src="logo.svg">`**, for one reason: the hollow bar is a *stroke*, and a stroke needs
 * a colour that changes with the ground. Bone on ink, near-black on paper (`brand/preview.png`). An `<img>`
 * carries the file's own `#EDE8E0` into both themes, so on light the mark would be half invisible — the
 * failure the spec names. The tokens are `--mark-stroke` and `--mark-fill`; a guard holds the stroke at 3:1
 * against the toolbar in both palettes.
 *
 * `aria-hidden`: it is the app's own name beside the account's, said again in the tab title. A screen reader
 * announcing "Hamrah" before every toolbar would be noise, not information. `data-logo` names it for `theme.spec.ts`,
 * which reads its hollow bar's stroke: since the sidebar's tools (UX-11 item 24) it is no longer the page's first
 * `<rect>` — the monitor and the calculator draw rectangles too, earlier in the page.
 */
export function Mark() {
  return (
    <svg className={styles.mark} viewBox="0 0 64 64" width="20" height="20" aria-hidden="true" focusable="false" data-logo>
      <rect className={styles.plan} x="15.5" y="11.5" width="11" height="41" rx="1" />
      <rect className={styles.trade} x="36" y="10" width="14" height="44" rx="1" />
    </svg>
  )
}

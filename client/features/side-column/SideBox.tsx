import type { ReactNode } from 'react'

import styles from './SideColumn.module.css'

/**
 * **One box of the side column: a heading with its fold, or the rail it folds to** (FIELD-3, D-636) — the position feed's
 * chrome (FIELD-1G, D-625), shared when the sessions box joined it. Whether it is open is the box's own, remembered per
 * browser under its own key; this draws either state and says which on `marker` (`open` / `folded`).
 */
export function SideBox({ marker, title, closeLabel, railLabel, railIcon, railCount, open, onToggle, children }: {
  marker: 'data-position-feed' | 'data-sessions-box' | 'data-wait-box' | 'data-signals-box' | 'data-liked-tips' | 'data-mistakes-box'
  title: string
  closeLabel: string
  railLabel: string
  railIcon: ReactNode
  railCount: ReactNode
  open: boolean
  onToggle: (open: boolean) => void
  children: ReactNode
}) {
  const state = { [marker]: open ? 'open' : 'folded' }
  return (
    <aside className={styles.box} aria-label={title} {...state}>
      {open ? (
        <>
          <h2 className={styles.head}>
            <span>{title}</span>
            <button type="button" className={styles.fold} aria-expanded="true" aria-label={closeLabel} title={closeLabel} onClick={() => { onToggle(false) }}>
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M9 6l6 6-6 6" />
              </svg>
            </button>
          </h2>
          {children}
        </>
      ) : (
        <button type="button" className={styles.rail} aria-expanded="false" aria-label={railLabel} title={railLabel} onClick={() => { onToggle(true) }}>
          {railIcon}
          {railCount}
        </button>
      )}
    </aside>
  )
}

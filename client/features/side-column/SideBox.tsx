import type { ReactNode } from 'react'

import styles from './SideColumn.module.css'
import { Icon } from '../../design/icons/index.ts'

/**
 * **One box of the side column: a heading with its fold, or the rail it folds to** (FIELD-3, D-636) — the position feed's
 * chrome (FIELD-1G, D-625), shared when the sessions box joined it. Whether it is open is the box's own, remembered per
 * browser under its own key; this draws either state and says which on `marker` (`open` / `folded`).
 *
 * `headAction` — one press beside the fold, in the open heading only (DESK-NOTIFY-1, D-1136: the signals box's speaker; the
 * plan's scope-warden cut 6 — one slot, not a general API).
 */
export function SideBox({ marker, title, closeLabel, railLabel, railIcon, railCount, open, onToggle, headAction, children }: {
  marker: 'data-position-feed' | 'data-day-results' | 'data-sessions-box' | 'data-guard-box' | 'data-wait-box' | 'data-signals-box' | 'data-liked-tips' | 'data-mistakes-box'
  title: string
  closeLabel: string
  railLabel: string
  railIcon: ReactNode
  railCount: ReactNode
  open: boolean
  onToggle: (open: boolean) => void
  headAction?: ReactNode
  children: ReactNode
}) {
  const state = { [marker]: open ? 'open' : 'folded' }
  return (
    <aside className={styles.box} aria-label={title} {...state}>
      {open ? (
        <>
          <h2 className={styles.head}>
            <span>{title}</span>
            {headAction === undefined ? null : <span className={styles.headAction}>{headAction}</span>}
            <button type="button" className={styles.fold} aria-expanded="true" aria-label={closeLabel} title={closeLabel} onClick={() => { onToggle(false) }}>
              <Icon name="chevron" size="glyph" />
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

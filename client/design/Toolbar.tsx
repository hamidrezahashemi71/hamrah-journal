import { createContext, useContext, type ReactNode } from 'react'

import { Mark } from './Mark.tsx'
import styles from './Toolbar.module.css'

/**
 * **What every toolbar ends with, whatever screen it is on** — the app preferences (13b).
 *
 * A slot rather than a prop, for two reasons. The pair belongs to the app, not to any screen, so passing it
 * to four toolbars would be four chances to forget it and a fifth screen bound to (D-176's argument for the
 * column wrapper). And `design/` may not import from `app/`: the preferences read `localStorage` and the
 * language context, which are app concerns, so the dependency has to point the other way — `App.tsx` fills
 * the slot, and this layer only says where it goes.
 *
 * `null` by default, so a toolbar rendered outside the app — a test, a future screen — is simply bare.
 */
export const ToolbarEndContext = createContext<ReactNode>(null)

/**
 * **What a toolbar starts with on every page but the journal: the back icon** (UX-10A item 5, D-1015) — a slot for the
 * end slot's reasons: `App.tsx` knows the route and fills it; this layer only says it goes first, at the start edge.
 */
export const ToolbarBackContext = createContext<ReactNode>(null)

/**
 * A row of actions with a title and an optional trailing group.
 *
 * Composition over configuration: the caller passes the controls as children rather than
 * describing them in props, so the toolbar never grows a `showDeleteButton` flag.
 */
interface ToolbarProps {
  title?: ReactNode
  children?: ReactNode
  /**
   * **Where the page's own presses go in a window of 47.5rem and under** (UX-14 item 3, D-1199). `one-row`, the default:
   * beside the title, as at every width. `two-rows`: on a row of their own under the bar's, at its trailing edge — for a
   * page whose presses do not fit beside the back step, the magnifier and the reload at 390 px (measured: «حساب‌ها»
   * 69 px over in English, «درس‌ها» 75). The bar's own row never changes.
   */
  narrow?: 'one-row' | 'two-rows'
}

export function Toolbar({ title, children, narrow = 'one-row' }: ToolbarProps) {
  const end = useContext(ToolbarEndContext)
  const back = useContext(ToolbarBackContext)

  return (
    <div className={narrow === 'two-rows' ? `${styles.toolbar} ${styles.twoRows}` : styles.toolbar} data-toolbar>
      {back}
      <Mark />
      {title !== undefined && <div className={styles.title}>{title}</div>}
      <div className={styles.actions}>{children}</div>
      {end !== null && <div className={styles.end}>{end}</div>}
    </div>
  )
}

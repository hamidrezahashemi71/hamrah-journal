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
}

export function Toolbar({ title, children }: ToolbarProps) {
  const end = useContext(ToolbarEndContext)
  const back = useContext(ToolbarBackContext)

  return (
    <div className={styles.toolbar} data-toolbar>
      {back}
      <Mark />
      {title !== undefined && <div className={styles.title}>{title}</div>}
      <div className={styles.actions}>{children}</div>
      {end !== null && <div className={styles.end}>{end}</div>}
    </div>
  )
}

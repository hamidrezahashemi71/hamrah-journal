import type { ReactNode } from 'react'

import styles from './Toolbar.module.css'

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
  return (
    <div className={styles.toolbar}>
      {title !== undefined && <div className={styles.title}>{title}</div>}
      <div className={styles.actions}>{children}</div>
    </div>
  )
}

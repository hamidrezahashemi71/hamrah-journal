import { useDirection } from '@radix-ui/react-direction'
import * as Menu from '@radix-ui/react-dropdown-menu'
import type { CSSProperties, ReactNode } from 'react'

import styles from './HeaderMenu.module.css'

/**
 * **A small menu where the pointer is** (UX-12 item 7, D-1115) — a card's right click. The header menu's own list and items
 * (`HeaderMenuAction`), held open by its caller and hung from a point: Radix's DropdownMenu with a trigger of no size at
 * `at`, so the arrows, Esc, a press outside and the side it opens on are the same everywhere (scope-warden's cut 2: no new
 * package). It is mounted only while it is open.
 */
export interface MenuPoint {
  readonly x: number
  readonly y: number
}

export function PointMenu({ at, label, onClose, onReturn, children }: {
  at: MenuPoint
  /** The menu's accessible name. */
  label: string
  onClose: () => void
  /** Where the keyboard goes once it has closed. */
  onReturn: () => void
  children: ReactNode
}) {
  const rtl = useDirection() === 'rtl'
  const place = { '--at-block': `${String(at.y)}px`, '--at-inline': `${String(rtl ? document.documentElement.clientWidth - at.x : at.x)}px` } as CSSProperties
  return (
    <Menu.Root open modal={false} onOpenChange={(open) => { if (!open) onClose() }}>
      <Menu.Trigger className={styles.point} style={place} tabIndex={-1} aria-label={label} />
      <Menu.Portal>
        <Menu.Content
          className={styles.content}
          align="start"
          sideOffset={2}
          collisionPadding={8}
          aria-label={label}
          data-point-menu
          data-own-click
          onCloseAutoFocus={(event) => { event.preventDefault(); onReturn() }}
        >
          {children}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  )
}

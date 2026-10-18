import * as Menu from '@radix-ui/react-dropdown-menu'
import type { ReactNode } from 'react'

import styles from './HeaderMenu.module.css'

/**
 * **A card header's «…» menu, on `@radix-ui/react-dropdown-menu`** (FIELD-1D, D-595 — the owner's plan-dialog ruling).
 *
 * The one new dependency of FIELD-1D, and what it replaced is a hand-made menu: a focus trap, arrow keys, Esc, a press
 * outside, a place on a 390 px screen and the side it opens on in Farsi — each its own edge case to own for years.
 * Radix does all of them; the direction comes from the app's `DirectionProvider`, as Tabs and Select take it.
 *
 * **One caller today — the tag picker — and the API is only what that picker needs** (scope-warden's limit): a
 * trigger, a heading, ticks that keep the menu open, one link out, and a line of text. Not a menu system: the card's
 * other actions stay where they are until he asks for them here.
 *
 * Rendered through a portal, unlike `SelectMenu`: a card is never inside a modal `<dialog>`, and in the page's own
 * stacking the menu must sit above the sticky day bar.
 */
export function HeaderMenu({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Menu.Root modal={false}>
      <Menu.Trigger className={styles.trigger} aria-label={label} title={label} data-card-menu>
        <span aria-hidden="true">⋯</span>
      </Menu.Trigger>
      <Menu.Portal>
        {/* React bubbles a portal's clicks up the component tree: `data-own-click` keeps a tick from opening the card (cardClick.ts). */}
        <Menu.Content className={styles.content} align="end" sideOffset={4} collisionPadding={8} data-card-menu-content data-own-click>
          {children}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  )
}

export function HeaderMenuLabel({ children }: { children: ReactNode }) {
  return <Menu.Label className={styles.label}>{children}</Menu.Label>
}

/** A tick that saves at once and leaves the menu open — so several tags are set in one visit. */
export function HeaderMenuCheck({ checked, disabled, onChange, children, ...data }: {
  checked: boolean
  disabled: boolean
  onChange: (checked: boolean) => void
  children: ReactNode
} & Record<`data-${string}`, string>) {
  return (
    <Menu.CheckboxItem
      className={styles.item}
      checked={checked}
      disabled={disabled}
      onCheckedChange={onChange}
      onSelect={(event) => { event.preventDefault() }}
      {...data}
    >
      <span className={styles.tick} aria-hidden="true">{checked ? '✓' : ''}</span>
      {children}
    </Menu.CheckboxItem>
  )
}

/** A way out of the menu — «مدیریت برچسب‌ها». */
export function HeaderMenuLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Menu.Item className={styles.item} asChild>
      <a href={href}>{children}</a>
    </Menu.Item>
  )
}

/** A line of text — an empty state, or a save that failed. */
export function HeaderMenuNote({ children, role }: { children: ReactNode; role?: 'alert' }) {
  return <p className={styles.note} role={role}>{children}</p>
}

export function HeaderMenuSeparator() {
  return <Menu.Separator className={styles.separator} />
}

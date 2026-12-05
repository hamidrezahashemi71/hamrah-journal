import { useDirection } from '@radix-ui/react-direction'
import * as Menu from '@radix-ui/react-dropdown-menu'
import { createContext, use, useRef, useState, type ReactNode } from 'react'

import { useCardOverflow } from './cardOverflow.tsx'
import styles from './HeaderMenu.module.css'
import { keepTheBoxFocused } from './HeaderMenuSearch.tsx'
import { MenuSearchSlot, rowKeyOf, type MenuSearchBox } from './menuSearch.ts'
import { portalTargetOf } from './portalTarget.ts'

/**
 * **A card header's «…» menu, on `@radix-ui/react-dropdown-menu`** (FIELD-1D, D-595 — the owner's plan-dialog ruling).
 *
 * The one new dependency of FIELD-1D, and what it replaced is a hand-made menu: a focus trap, arrow keys, Esc, a press
 * outside, a place on a 390 px screen and the side it opens on in Farsi — each its own edge case to own for years.
 * Radix does all of them; the direction comes from the app's `DirectionProvider`, as Tabs and Select take it.
 *
 * **One caller today — the tag picker — and the API is only what that picker needs** (scope-warden's limit): a
 * trigger, a heading, ticks that keep the menu open, one link out, and a line of text. Not a menu system: the card's
 * other actions stay where they are until he asks for them here. **He asked** (WRAP-3-LIVE item 3, D-762): an action that
 * does not fit beside the kind chip is offered here, first, and the menu presses its real, hidden button.
 *
 * Rendered through a portal, unlike `SelectMenu`: a card is never inside a modal `<dialog>`, and in the page's own
 * stacking the menu must sit above the sticky day bar. **Inside a modal** — the lesson form's tags (TAG-2, D-1085) — the
 * portal is that dialog itself (`portalTargetOf`), for the page under a modal is inert.
 *
 * **With a search box** (`HeaderMenuSearch`, UX-13 item 1, D-1152) the box is the focus when the menu opens (it takes it
 * as it mounts; Radix's focus scope, finding the focus already inside, leaves it there), and a plain character pressed on a
 * row goes into it: the content's `onKeyDown` is composed BEFORE Radix's, whose own runs only when the event is not
 * prevented — so its typeahead never moves the focus to a row while he types a name. And a row the pointer leaves — or that
 * a narrowing search slides from under it — never takes the focus from the box (`keepTheBoxFocused`, every row, D-1160).
 */
const MenuClose = createContext<() => void>(() => undefined)

/**
 * **Closes the «…» it is drawn in** — for a command whose answer must be read before the menu goes (`HeaderMenuAction`
 * `closes="when-answered"`): «تکثیر» refused while the day is paused says so inline (PAUSE-1, D-1124), and closes on success.
 */
export function useHeaderMenuClose(): () => void {
  return use(MenuClose)
}

export function HeaderMenu({ label, children }: { label: string; children: ReactNode }) {
  const overflow = useCardOverflow()
  const [trigger, setTrigger] = useState<HTMLButtonElement | null>(null)
  const [open, setOpen] = useState(false)
  const search = useRef<MenuSearchBox | null>(null)
  return (
    <Menu.Root modal={false} open={open} onOpenChange={setOpen}>
      <Menu.Trigger ref={setTrigger} className={styles.trigger} aria-label={label} title={label} data-card-menu>
        <span aria-hidden="true">⋯</span>
      </Menu.Trigger>
      <Menu.Portal container={portalTargetOf(trigger)}>
        {/* React bubbles a portal's clicks up the component tree: `data-own-click` keeps a tick from opening the card (cardClick.ts). */}
        <Menu.Content
          className={styles.content} align="end" sideOffset={4} collisionPadding={8} data-card-menu-content data-own-click
          onKeyDown={(event) => {
            if (search.current === null || rowKeyOf(event) === 'row') return
            event.preventDefault()
            search.current.take(event.key)
          }}
        >
          {overflow.map((entry) => (
            <Menu.Item
              key={entry.key} className={styles.item} disabled={entry.disabled} onSelect={() => { entry.target.click() }} onPointerLeave={keepTheBoxFocused}
              data-card-menu-action
            >
              {entry.label}
            </Menu.Item>
          ))}
          {overflow.length > 0 && <Menu.Separator className={styles.separator} />}
          <MenuSearchSlot value={search}><MenuClose value={() => { setOpen(false) }}>{children}</MenuClose></MenuSearchSlot>
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  )
}

export function HeaderMenuLabel({ children }: { children: ReactNode }) {
  return <Menu.Label className={styles.label}>{children}</Menu.Label>
}

/**
 * A tick that saves at once. `after` (rule 12; UX-13 item 1, D-1152) — what the menu does then: `close`, as a tag's pick
 * by his ruling (one tag a visit, the focus back on «…»); `stay`, so a list's ticks are set in one visit (the attach list).
 */
export function HeaderMenuCheck({ checked, disabled, after, onChange, children, ...data }: {
  checked: boolean
  disabled: boolean
  after: 'stay' | 'close'
  onChange: (checked: boolean) => void
  children: ReactNode
} & Record<`data-${string}`, string>) {
  return (
    <Menu.CheckboxItem
      className={styles.item}
      checked={checked}
      disabled={disabled}
      onCheckedChange={onChange}
      onSelect={(event) => { if (after === 'stay') event.preventDefault() }}
      onPointerLeave={keepTheBoxFocused}
      {...data}
    >
      <span className={styles.tick} aria-hidden="true">{checked ? '✓' : ''}</span>
      {children}
    </Menu.CheckboxItem>
  )
}

/**
 * **A list folded under one item** (UX-10A item 1, D-1015) — «زیر کارتی قدیمی‌تر»: one press opens or folds it and the menu
 * stays open, so the list's ticks are a second press away and a long day's cards do not crowd the menu. `aria-expanded`
 * says which; the glyph is the chevron's own, turned by the page's direction.
 */
export function HeaderMenuFold({ open, onToggle, children, ...data }: { open: boolean; onToggle: () => void; children: ReactNode } & Record<`data-${string}`, string>) {
  const rtl = useDirection() === 'rtl'
  return (
    <Menu.Item className={styles.item} aria-expanded={open} onSelect={(event) => { event.preventDefault(); onToggle() }} onPointerLeave={keepTheBoxFocused} {...data}>
      <span className={styles.tick} aria-hidden="true">{open ? '▾' : rtl ? '◂' : '▸'}</span>
      {children}
    </Menu.Item>
  )
}

/**
 * **A list four rows high** (UX-13 item 1, D-1152): the rest by scrolling inside it, so a long list never pushes the
 * menu's way out below the screen; Radix's arrow keys scroll the focused row into view. Four — `--menu-row` each — is the
 * one height asked for; another is a new class, not a number passed in.
 */
export function HeaderMenuList({ rows, children }: { rows: 4; children: ReactNode }) {
  return <div className={styles.list} data-menu-list={rows}>{children}</div>
}

/** A way out of the menu — «مدیریت برچسب‌ها». */
export function HeaderMenuLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Menu.Item className={styles.item} onPointerLeave={keepTheBoxFocused} asChild>
      <a href={href}>{children}</a>
    </Menu.Item>
  )
}

/**
 * A command: the menu closes and it runs — «خواندن», the keyboard's way to the read screen (READ-1). Shut while it may not.
 * `closes` (rule 12): `at-once`, as every command; `when-answered` keeps the menu open until the command closes it
 * (`useHeaderMenuClose`) — so a refusal is said in the menu, inline (D-818), never lost with it.
 */
export function HeaderMenuAction({ onSelect, disabled = false, closes = 'at-once', children, ...data }: {
  onSelect: () => void
  disabled?: boolean
  closes?: 'at-once' | 'when-answered'
  children: ReactNode
} & { [key: `data-${string}`]: string }) {
  return (
    <Menu.Item
      className={styles.item} disabled={disabled} onSelect={(event) => { if (closes === 'when-answered') event.preventDefault(); onSelect() }}
      onPointerLeave={keepTheBoxFocused} {...data}
    >
      {children}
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

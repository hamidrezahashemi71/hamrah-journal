import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode, Ref } from 'react'

import { Button } from './Button.tsx'
import buttonStyles from './Button.module.css'
import { Icon, type IconName } from './icons/index.ts'
import styles from './IconButton.module.css'
import { Tooltip } from './Tooltip.tsx'

/**
 * **An action as an icon** (UX-6A item 4, D-813): the pencil and the trash that replaced every text «ویرایش» / «حذف»
 * in the app — cards, the waiting list, tags, setups, sources, alerts, accounts. Narrow, so it fits the fixed action
 * slots (UX-1 rule 1, D-762) without taking the title's room.
 *
 * Explicit variants (CLAUDE.md rule 12): `icon` says what is drawn, `tone` whether it is the destructive kind. `label` is
 * required — it is the button's accessible name (`aria-label`) and the tooltip's text, so an icon can never be unnamed,
 * and a spec or a screen reader finds it by the same word the text button had. A confirmation before a delete stays the
 * caller's, unchanged.
 *
 * The day bar's controls are icons too (UX-10A item 3, D-1015) — filter, fold all, unfold all, sync, the day's order —
 * each named by the words its text button had. `badge` is what a control must still say beside its glyph (the filter's
 * dot and «N از M» while it is on); `hint` is a longer tooltip under the name, where the text button had a `title`.
 *
 * **A place, not an action** (UX-11 items 24 and 25, D-1069): given `href`, it is an `<a>` in the same look — the
 * sidebar's tools and the accounts page's way to the archived ones — so the browser's own link behaviour holds, and
 * `current` marks the page on screen (`aria-current="page"`), as the sidebar's list marks its names.
 */
export type IconTone = 'neutral' | 'danger'
/** `action`: a `Button` `sm`, for a row's or a bar's actions. `mark`: the ★'s own box, for a toggle beside it on a header. */
export type IconSize = 'action' | 'mark'

interface Named {
  icon: IconName
  label: string
  /** The tooltip's second line, under `label`. */
  hint?: string
}

interface IconActionProps extends Named, Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'className' | 'children' | 'aria-label' | 'title'> {
  href?: undefined
  tone?: IconTone
  size?: IconSize
  /** Said beside the glyph, inside the button — never the name; `label` names it. */
  badge?: ReactNode
  ref?: Ref<HTMLButtonElement>
}

interface IconLinkProps extends Named, Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'className' | 'children' | 'aria-label' | 'title' | 'aria-current' | 'href'> {
  href: string
  /** The page on screen is this link's — `aria-current="page"`, worn as the sidebar's current name. */
  current?: boolean
  ref?: Ref<HTMLAnchorElement>
}

const tipOf = (label: string, hint: string | undefined): ReactNode => (hint === undefined ? label : <>{label}<br />{hint}</>)

export function IconButton(props: IconActionProps | IconLinkProps) {
  if (props.href !== undefined) {
    const { icon, label, hint, current = false, ...link } = props
    return (
      <Tooltip text={tipOf(label, hint)}>
        <a {...link} className={`${buttonStyles.button} ${buttonStyles.ghost} ${buttonStyles.sm} ${styles.link}`} aria-label={label} aria-current={current ? 'page' : undefined} data-icon={icon}>
          <Icon name={icon} size="glyph" />
        </a>
      </Tooltip>
    )
  }
  const { icon, label, hint, tone = 'neutral', size = 'action', badge, ...button } = props
  return (
    <Tooltip text={tipOf(label, hint)}>
      {size === 'mark' ? (
        <button {...button} type="button" className={styles.mark} aria-label={label} data-icon={icon}>
          <Icon name={icon} size="glyph" />
          {badge}
        </button>
      ) : (
        <Button {...button} variant={tone === 'danger' ? 'danger' : 'ghost'} size="sm" aria-label={label} data-icon={icon}>
          <Icon name={icon} size="glyph" />
          {badge}
        </Button>
      )}
    </Tooltip>
  )
}

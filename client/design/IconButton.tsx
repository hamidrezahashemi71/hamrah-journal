import type { ButtonHTMLAttributes, ReactNode, Ref } from 'react'

import { Button } from './Button.tsx'
import { Glyph, type IconName } from './Glyph.tsx'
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
 */
export type { IconName } from './Glyph.tsx'
export type IconTone = 'neutral' | 'danger'
/** `action`: a `Button` `sm`, for a row's or a bar's actions. `mark`: the ★'s own box, for a toggle beside it on a header. */
export type IconSize = 'action' | 'mark'

interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'className' | 'children' | 'aria-label' | 'title'> {
  icon: IconName
  label: string
  tone?: IconTone
  size?: IconSize
  /** Said beside the glyph, inside the button — never the name; `label` names it. */
  badge?: ReactNode
  /** The tooltip's second line, under `label`. */
  hint?: string
  ref?: Ref<HTMLButtonElement>
}

export function IconButton({ icon, label, tone = 'neutral', size = 'action', badge, hint, ...props }: IconButtonProps) {
  return (
    <Tooltip text={hint === undefined ? label : <>{label}<br />{hint}</>}>
      {size === 'mark' ? (
        <button {...props} type="button" className={styles.mark} aria-label={label} data-icon={icon}>
          <Glyph icon={icon} />
          {badge}
        </button>
      ) : (
        <Button {...props} variant={tone === 'danger' ? 'danger' : 'ghost'} size="sm" aria-label={label} data-icon={icon}>
          <Glyph icon={icon} />
          {badge}
        </Button>
      )}
    </Tooltip>
  )
}

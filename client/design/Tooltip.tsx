import * as RadixTooltip from '@radix-ui/react-tooltip'
import type { ReactElement, ReactNode } from 'react'

import styles from './Tooltip.module.css'

/**
 * **One tooltip for the whole app** (UX-6A items 4 and 6, D-813): opens on hover **and** on keyboard focus, closes on
 * Esc and on leaving. It replaces the native `title=` on icon buttons and hints — a `title` never opens on focus, so a
 * keyboard never sees it.
 *
 * **No portal**, for `SelectMenu`'s reason: a portal lands in `document.body`, under a modal `<dialog>`'s top layer, and
 * most hints are in dialogs. Rendered in place it stays inside the dialog; Radix's popper places it `position: fixed`, so
 * a card's `overflow` does not clip it either.
 *
 * `children` is the one element it describes (a button), which must take a `ref` and spread props — `Button` does.
 * Radix names it: the open tooltip is the trigger's `aria-describedby`.
 */
export function Tooltip({ text, children }: { text: ReactNode; children: ReactElement }) {
  return (
    <RadixTooltip.Provider delayDuration={300} skipDelayDuration={150}>
      <RadixTooltip.Root>
        <RadixTooltip.Trigger asChild>{children}</RadixTooltip.Trigger>
        <RadixTooltip.Content className={styles.tip} sideOffset={4} collisionPadding={8} dir="auto" data-tooltip>
          {text}
        </RadixTooltip.Content>
      </RadixTooltip.Root>
    </RadixTooltip.Provider>
  )
}

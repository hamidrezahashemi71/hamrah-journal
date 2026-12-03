import { useDirection } from '@radix-ui/react-direction'
import { useRef, type KeyboardEvent, type ReactNode } from 'react'

import styles from './Tabs.module.css'

/** One tab: its key (the caller's), and its name as drawn. */
export interface TabItem {
  readonly key: string
  readonly label: ReactNode
}

/** A tab's id and its panel's — the tab `aria-controls` its panel, the panel `aria-labelledby` its tab. */
export function tabIdsOf(idBase: string, key: string): { readonly tab: string; readonly panel: string } {
  return { tab: `${idBase}-tab-${key}`, panel: `${idBase}-panel-${key}` }
}

/** The key the arrow keys, Home and End move to — the page's direction turns the arrows (RTL: ← is the next tab). */
export function tabKeyAfter(keys: readonly string[], current: string, key: string, rtl: boolean): string | null {
  const at = keys.indexOf(current)
  if (at === -1 || keys.length === 0) return null
  const last = keys.length - 1
  if (key === 'Home') return keys[0] ?? null
  if (key === 'End') return keys[last] ?? null
  const forward = rtl ? 'ArrowLeft' : 'ArrowRight'
  const back = rtl ? 'ArrowRight' : 'ArrowLeft'
  if (key === forward) return keys[at === last ? 0 : at + 1] ?? null
  if (key === back) return keys[at === 0 ? last : at - 1] ?? null
  return null
}

/**
 * **A row of tabs** (CHART-1, the plan's §2.4; the shelf's one tablist, one variant) — WAI-ARIA's tabs: a `tablist`
 * named by `label`, each tab a `button` `role="tab"`, `aria-selected` on the one shown and in the Tab order alone (the
 * others `-1`); ← → move along the row as the page reads (turned by its direction), Home and End to its ends, and moving
 * selects (automatic activation). The panel is the caller's: `tabIdsOf` gives its id and its tab's.
 *
 * The one shown wears the primary ink over a 2-px rule in it, the others the secondary ink — a rule as well as the
 * ink, never colour alone (law 1). Tokens and logical properties only; no portal, so it works in the plans window.
 */
export function Tabs({ label, tabs, current, onSelect, idBase }: {
  readonly label: string
  readonly tabs: readonly TabItem[]
  readonly current: string
  readonly onSelect: (key: string) => void
  readonly idBase: string
}) {
  const rtl = useDirection() === 'rtl'
  const buttons = useRef(new Map<string, HTMLButtonElement>())

  function move(event: KeyboardEvent<HTMLDivElement>): void {
    const next = tabKeyAfter(tabs.map((tab) => tab.key), current, event.key, rtl)
    if (next === null) return
    event.preventDefault()
    onSelect(next)
    buttons.current.get(next)?.focus()
  }

  return (
    <div role="tablist" aria-label={label} className={styles.tabs} onKeyDown={move}>
      {tabs.map((tab) => {
        const selected = tab.key === current
        const ids = tabIdsOf(idBase, tab.key)
        return (
          <button
            key={tab.key}
            ref={(element) => { if (element === null) buttons.current.delete(tab.key); else buttons.current.set(tab.key, element) }}
            type="button"
            role="tab"
            id={ids.tab}
            aria-selected={selected}
            aria-controls={ids.panel}
            tabIndex={selected ? 0 : -1}
            className={styles.tab}
            data-tab={tab.key}
            onClick={() => { onSelect(tab.key) }}
          >
            {tab.label}
          </button>
        )
      })}
    </div>
  )
}

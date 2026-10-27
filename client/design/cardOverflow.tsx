import { createContext, useContext, useLayoutEffect, useState, type RefObject } from 'react'

import { fitActions } from './actionFit.ts'

/**
 * **A card's actions that did not fit its header, offered in its «…» menu** (WRAP-3-LIVE item 3, D-762).
 *
 * The action slot sits in the card's fixed corner (UX-1 item 1, D-362) and takes no width from the kind chip: the
 * slot is absolute, so the chip and the time are never squeezed, at rest or on hover. What fits beside the chip stays
 * inline (`fitActions`); the rest **stays mounted**, hidden and out of the flow, and the menu presses its real button —
 * so an action that opens its own dialog (🔔, a reminder) keeps that dialog when the menu closes.
 *
 * Read from the DOM, not from the kinds: the shell never knows which actions a card has (rule 7) — each is a
 * `[data-action-item]` with a `data-action-priority`, which `CardActions` writes.
 */
export interface OverflowEntry {
  readonly key: string
  readonly label: string
  readonly disabled: boolean
  /** The real button, still mounted in the hidden item — the menu presses it. */
  readonly target: HTMLButtonElement
}

const NONE: readonly OverflowEntry[] = []
export const CardOverflowContext = createContext<readonly OverflowEntry[]>(NONE)
export const useCardOverflow = (): readonly OverflowEntry[] => useContext(CardOverflowContext)

/** The flag a hidden action carries — its style is `CardShell.module.css`'s. */
const OVERFLOW = 'data-action-overflow'

interface FitRefs {
  readonly header: RefObject<HTMLElement | null>
  readonly chip: RefObject<HTMLElement | null>
  readonly slot: RefObject<HTMLElement | null>
}

/** Fits the slot's actions to the room between the chip and the corner, on every resize and every change of actions. */
export function useActionFit({ header, chip, slot }: FitRefs, enabled: boolean): readonly OverflowEntry[] {
  const [entries, setEntries] = useState<readonly OverflowEntry[]>(NONE)

  useLayoutEffect(() => {
    const headerBox = header.current
    const chipBox = chip.current
    const slotBox = slot.current
    if (!enabled || headerBox === null || chipBox === null || slotBox === null) return undefined

    const fit = (): void => {
      const items = [...slotBox.querySelectorAll<HTMLElement>(':scope > [data-action-item]')]
      const rtl = getComputedStyle(headerBox).direction === 'rtl'
      const gap = Number.parseInt(getComputedStyle(slotBox).columnGap, 10) || 0
      const between = Number.parseInt(getComputedStyle(headerBox).columnGap, 10) || 0
      const chipRect = chipBox.getBoundingClientRect()
      const slotRect = slotBox.getBoundingClientRect()
      // The slot's corner edge is fixed; the room runs from it to the chip, less the header's own gap.
      const room = (rtl ? chipRect.left - slotRect.left : slotRect.right - chipRect.right) - between
      const inline = fitActions(
        items.map((item) => ({ width: item.getBoundingClientRect().width, priority: Number(item.dataset.actionPriority ?? '2') })),
        room,
        gap,
      )
      const next: OverflowEntry[] = []
      items.forEach((item, index) => {
        const hidden = inline[index] !== true
        if (item.hasAttribute(OVERFLOW) !== hidden) item.toggleAttribute(OVERFLOW, hidden)
        if (!hidden) return
        // Every button the item holds is its own entry — a mistake proposal is one per mistake. A kept place (tabindex -1) is none.
        item.querySelectorAll<HTMLButtonElement>('button:not([tabindex="-1"])').forEach((button, n) => {
          const label = button.getAttribute('aria-label') ?? button.textContent?.trim() ?? ''
          next.push({ key: `${String(index)}-${String(n)}`, label, disabled: button.disabled, target: button })
        })
      })
      setEntries((before) => (sameEntries(before, next) ? before : next))
    }

    fit()
    const resized = new ResizeObserver(fit)
    resized.observe(headerBox)
    const changed = new MutationObserver(fit)
    changed.observe(slotBox, { childList: true, subtree: true, characterData: true, attributeFilter: ['disabled', 'aria-label'] })
    return () => {
      resized.disconnect()
      changed.disconnect()
    }
  }, [header, chip, slot, enabled])

  return entries
}

const sameEntries = (a: readonly OverflowEntry[], b: readonly OverflowEntry[]): boolean =>
  a.length === b.length && a.every((entry, index) => entry.target === b[index]?.target && entry.label === b[index]?.label && entry.disabled === b[index]?.disabled)

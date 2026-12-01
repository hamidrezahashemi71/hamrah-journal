import { useLayoutEffect, useState, type RefObject } from 'react'

import { glanceFits, widthOfRow } from './glanceFit.ts'

/** Where a folded card's glance is drawn: on the header's row, or on a line of its own under the summary. */
export type GlancePlace = 'row' | 'under'

interface GlanceRefs {
  readonly header: RefObject<HTMLElement | null>
  readonly lead: RefObject<HTMLElement | null>
  /** The glance's box; its first element holds the figures as its own children. */
  readonly glance: RefObject<HTMLElement | null>
}

const gapOf = (element: Element): number => Number.parseInt(getComputedStyle(element).columnGap, 10) || 0
const widthOf = (element: Element): number => element.getBoundingClientRect().width
/** A part's own width, uncut: what it holds, where it was squeezed below that. */
const naturalWidth = (element: Element): number => Math.max(element.scrollWidth, Math.ceil(widthOf(element)))
const naturalRow = (element: Element): number => widthOfRow([...element.children].map(naturalWidth), gapOf(element))

/** Measures the header's row for `glanceFits` — on every resize, and on any change of the lead or of the figures. */
export function useGlanceFit({ header, lead, glance }: GlanceRefs, enabled: boolean): GlancePlace {
  const [place, setPlace] = useState<GlancePlace>('under')

  useLayoutEffect(() => {
    const [headerBox, leadBox, glanceBox] = [header.current, lead.current, glance.current]
    if (!enabled || headerBox === null || leadBox === null || glanceBox === null) return undefined

    const fit = (): void => {
      const figures = glanceBox.firstElementChild
      const rest = [...headerBox.children].filter((part) => part !== leadBox && part !== glanceBox).map(widthOf)
      const room = { header: headerBox.clientWidth, lead: naturalRow(leadBox), glance: figures === null ? 0 : naturalRow(figures), rest, gap: gapOf(headerBox) }
      setPlace(glanceFits(room) ? 'row' : 'under')
    }

    fit()
    const resized = new ResizeObserver(fit)
    resized.observe(headerBox)
    if (glanceBox.firstElementChild !== null) resized.observe(glanceBox.firstElementChild) // a font that arrives late changes it
    const changed = new MutationObserver(fit)
    for (const box of [leadBox, glanceBox]) changed.observe(box, { childList: true, subtree: true, characterData: true })
    return () => {
      resized.disconnect()
      changed.disconnect()
    }
    // `place`: the box is drawn elsewhere once it moves, and that one is the one to watch.
  }, [header, lead, glance, enabled, place])

  return place
}

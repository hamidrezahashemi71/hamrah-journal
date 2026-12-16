import { useLayoutEffect, useState } from 'react'

import { useDayColumns } from './dayColumnsContext.ts'
import { feedFits, pxOf, roomBefore } from './fits.ts'

interface Measured {
  readonly room: number | null
  readonly edge: number | null
  readonly need: number | null
}

/**
 * **The room before the column — the start column's** (GUARD-BOX-1 C5; D-1143), measured as `useSideColumnFits` measures
 * the other side: the window, the column and the navigation rail watched, the rail frame by frame through its slide (the
 * column moves as it goes). The need is `--feed-room`, the same token; the rail is the one element marked `data-rail`.
 *
 * `edge` is the column's inline-start edge from the window's inline-start side — what the start column stands from.
 * CLOCK-1 puts its clock in the same column, by the same measure: no room, not drawn. Hidden by his choice (COL-HIDE-1,
 * D-1206) is not drawn either, for every reader — «آخرین خواندن» then joins the guard's now, as at a narrow width.
 */
export function useStartColumnFits(): { readonly fits: boolean; readonly room: number | null; readonly edge: number | null } {
  // His arrangement of the columns (COL-HIDE-1, D-1206): the day column can move without changing size (its strip), which
  // no observer sees — so a new arrangement is measured again.
  const { plan } = useDayColumns()
  const arrangement = plan.around === null ? 'today' : `${String(plan.around.start)} ${String(plan.around.end)} ${String(plan.allows.day)}`
  const [measured, setMeasured] = useState<Measured>({ room: null, edge: null, need: null })

  useLayoutEffect(() => {
    const root = document.documentElement
    const measure = (): void => {
      const column = document.querySelector('[data-column]')?.getBoundingClientRect() ?? null
      const width = root.clientWidth
      const direction = root.dir === 'rtl' ? 'rtl' : 'ltr'
      // No rail on the page: the window's own inline-start edge, a box of no width.
      const start = direction === 'rtl' ? width : 0
      const rail = document.querySelector('[data-rail]')?.getBoundingClientRect() ?? { left: start, right: start }
      const need = pxOf(getComputedStyle(root).getPropertyValue('--feed-room'))
      const room = column === null ? null : roomBefore(column, rail, direction)
      const edge = column === null ? null : Math.floor(direction === 'rtl' ? width - column.right : column.left)
      setMeasured((was) => (was.room === room && was.edge === edge && was.need === need ? was : { room, edge, need }))
    }
    measure()
    const observer = new ResizeObserver(measure)
    for (const watched of [document.querySelector('[data-column]'), document.querySelector('[data-rail]')]) {
      if (watched !== null) observer.observe(watched)
    }
    window.addEventListener('resize', measure)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [arrangement])

  return { fits: plan.allows.clock && feedFits(measured.room, measured.need), room: measured.room, edge: measured.edge }
}

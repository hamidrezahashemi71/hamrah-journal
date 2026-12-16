import { useLayoutEffect, useState } from 'react'

import { useDayColumns } from './dayColumnsContext.ts'
import { feedFits, pxOf, roomBeside } from './fits.ts'

/**
 * **The room past the column, measured as the window and the rail change** (FIELD-1G, D-625) — the side column's since
 * FIELD-3: the sessions box and the position feed are drawn there together, or neither is. The column does not
 * resize when the rail slides — it moves — so the rail is watched too, frame by frame through its slide. The page's
 * direction is set once per load (a language change reloads, D-163), so it is read with each measure.
 *
 * `room` is what the box's position is worked out from: it stands `--feed-room`'s spare either side, beside the column.
 *
 * **Hidden by his choice is not drawn** (COL-HIDE-1, D-1206): `fits` is false for every reader — the header's sessions row,
 * the guard's line, the day's results line — exactly as at a width with no room, so hiding the column silences nothing.
 */
export function useSideColumnFits(): { readonly fits: boolean; readonly room: number | null } {
  // His arrangement of the columns (COL-HIDE-1, D-1206): the day column can move without changing size (its strip), which
  // no observer sees — so a new arrangement is measured again.
  const { plan } = useDayColumns()
  const arrangement = plan.around === null ? 'today' : `${String(plan.around.start)} ${String(plan.around.end)} ${String(plan.allows.day)}`
  const [measured, setMeasured] = useState<{ room: number | null; need: number | null }>({ room: null, need: null })

  // Before paint, so the header's sessions row and the column are decided in the first frame — neither flickers in.
  useLayoutEffect(() => {
    const root = document.documentElement
    const measure = (): void => {
      const column = document.querySelector('[data-column]')
      const need = pxOf(getComputedStyle(root).getPropertyValue('--feed-room'))
      const room = column === null ? null : roomBeside(column.getBoundingClientRect(), root.clientWidth, root.dir === 'rtl' ? 'rtl' : 'ltr')
      setMeasured((was) => (was.room === room && was.need === need ? was : { room, need }))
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

  return { fits: plan.allows.side && feedFits(measured.room, measured.need), room: measured.room }
}

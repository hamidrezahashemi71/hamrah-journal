import { useEffect, useState } from 'react'

import { feedFits, pxOf, roomBeside } from './fits.ts'

/**
 * **The room past the column, measured as the window and the rail change** (FIELD-1G, D-625). The column does not
 * resize when the rail slides — it moves — so the rail is watched too, frame by frame through its slide. The page's
 * direction is set once per load (a language change reloads, D-163), so it is read with each measure.
 *
 * `room` is what the box's position is worked out from: it stands `--feed-room`'s spare either side, beside the column.
 */
export function useFeedFits(): { readonly fits: boolean; readonly room: number | null } {
  const [measured, setMeasured] = useState<{ room: number | null; need: number | null }>({ room: null, need: null })

  useEffect(() => {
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
  }, [])

  return { fits: feedFits(measured.room, measured.need), room: measured.room }
}

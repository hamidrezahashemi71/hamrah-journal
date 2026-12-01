import { useState, type DragEvent } from 'react'

import { dropOf } from './staged.ts'

/**
 * **A thumbnail dragged onto another's place** (UX-12 item 6, D-1114) — the browser's own drag, as the waiting list's and the
 * card's; no package. The strip's own type is what it carries, so a thumbnail takes a thumbnail and nothing else: a file
 * still falls to the zone around it (`ImageDropZone`), which never lights for this drag and never calls it "not an image".
 *
 * A drop is the arrows' own move (`dropOf` → `onMove`), so it is written at Save and refused while a save holds the strip
 * exactly as theirs is. Touch has no such drag: the arrows are its way, and the keyboard's.
 */
const SHOT_TYPE = 'application/x-hamrah-shot'

const carriesShot = (event: DragEvent): boolean => event.dataTransfer.types.includes(SHOT_TYPE)

export function useShotDrag(count: number, onMove: (index: number, delta: number) => void) {
  const [over, setOver] = useState<number | null>(null)
  return (index: number) => ({
    draggable: true,
    onDragStart: (event: DragEvent<HTMLElement>) => {
      event.dataTransfer.setData(SHOT_TYPE, String(index))
      event.dataTransfer.effectAllowed = 'move'
    },
    onDragOver: (event: DragEvent<HTMLElement>) => {
      if (!carriesShot(event)) return
      event.preventDefault()
      event.stopPropagation()
      event.dataTransfer.dropEffect = 'move'
      if (over !== index) setOver(index)
    },
    onDragLeave: (event: DragEvent<HTMLElement>) => {
      if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return
      setOver((current) => (current === index ? null : current))
    },
    onDrop: (event: DragEvent<HTMLElement>) => {
      setOver(null)
      if (!carriesShot(event)) return
      event.preventDefault()
      event.stopPropagation()
      const drop = dropOf(event.dataTransfer.getData(SHOT_TYPE), index, count)
      if (drop !== null) onMove(drop.index, drop.delta)
    },
    onDragEnd: () => { setOver(null) },
    'data-drop-target': over === index ? '' : undefined,
  })
}

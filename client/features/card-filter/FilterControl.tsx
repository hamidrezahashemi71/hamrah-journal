import { useCallback, useMemo, useRef, useState } from 'react'

import type { Tag } from '../../../shared/schemas/tag.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { BelowBar, focusIsWithin, IconButton, useDismiss, type DismissedBy } from '../../design/index.ts'
import { useKindName } from '../cards/kinds/index.ts'
import { EMPTY_FILTER, type CardFilter } from './filter.ts'
import { FilterLine } from './FilterLine.tsx'
import { FilterStrip } from './FilterStrip.tsx'
import { FILTER_WORDS } from './locale/index.ts'
import type { DayFilter } from './useCardFilter.ts'
import styles from './Filter.module.css'

/**
 * **«فیلتر» beside the fold buttons** (FIELD-1D, D-598): a quiet button in the day's bar, its strip of chips below the bar
 * (`BelowBar`, D-369; `FilterStrip`), and — while a filter is on — a line at the bar's own foot that says so (`FilterLine`);
 * the button then carries a dot.
 *
 * **How it closes** (UX-12 item 9, his ruling (a) of 2026-11-23 14:51; D-1110, amending D-1070): on ONE choice — a box or a name
 * alike, and «پاک کردن فیلتر» — the focus back on «فیلتر»; a second choice is a second open. Esc, wherever the focus is, and a
 * press outside close it too, as before. Opening the tags is not a choice.
 */
export function FilterControl({ filter, tags }: { filter: DayFilter; tags: readonly Tag[] }) {
  const words = useWords(FILTER_WORDS)
  const nameOf = useKindName()
  const [open, setOpen] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const inside = useMemo(() => [trigger, panel], [])
  const { filter: current, change, on, day } = filter

  const closeToTrigger = useCallback((): void => {
    setOpen(false)
    trigger.current?.focus()
  }, [])
  // Esc hands the focus back to «فیلتر» when it was the panel's; a press outside, or an Esc from another control, leaves it.
  const dismiss = useCallback((by: DismissedBy): void => {
    if (by === 'escape' && focusIsWithin(inside)) closeToTrigger()
    else setOpen(false)
  }, [closeToTrigger, inside])
  useDismiss(open, inside, dismiss)

  const choose = (next: CardFilter): void => {
    change(next)
    closeToTrigger()
  }

  return (
    <>
      <IconButton
        ref={trigger}
        icon="filter"
        label={words.button}
        hint={words.hint}
        aria-expanded={open}
        data-card-filter={on ? 'on' : 'off'}
        onClick={() => { setOpen((was) => !was) }}
        // An icon since UX-10A item 3 (D-1015); while on, it still says so beside the glyph — the dot; the line says the rest.
        badge={on && <span className={styles.dot} aria-hidden="true" />}
      />
      {on && <FilterLine filter={current} tags={tags} day={day} nameOf={nameOf} onClear={() => { choose(EMPTY_FILTER) }} />}
      {open && (
        <BelowBar>
          <FilterStrip ref={panel} filter={current} tags={tags.filter((tag) => tag.archived_at === null)} nameOf={nameOf} onChoose={choose} />
        </BelowBar>
      )}
    </>
  )
}

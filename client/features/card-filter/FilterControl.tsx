import { useState, type CSSProperties } from 'react'

import { CARD_KIND_LIST } from '../../../shared/card-kinds/index.ts'
import type { CardKindId } from '../../../shared/card-kinds/types.ts'
import { tagLabel, type Tag } from '../../../shared/schemas/tag.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { BelowBar, Button, IconButton } from '../../design/index.ts'
import { useKindName } from '../cards/kinds/index.ts'
import { EMPTY_FILTER, type CardFilter } from './filter.ts'
import { FILTER_WORDS } from './locale/index.ts'
import type { DayFilter } from './useCardFilter.ts'
import styles from './Filter.module.css'

/**
 * **«فیلتر» beside the fold buttons** (FIELD-1D, D-598): a quiet button in the day's bar, and its panel of ticks below
 * the bar (`BelowBar`, D-369) — the kinds, his active tags with «بدون برچسب», and «ستاره‌دار». While a filter is on the
 * button carries a dot and «N از M»; «پاک کردن فیلتر» ends it. Esc closes the panel. The kinds are the registry's, by
 * their own names (UX-11 item 5) — never named here.
 */
export function FilterControl({ filter, tags }: { filter: DayFilter; tags: readonly Tag[] }) {
  const words = useWords(FILTER_WORDS)
  const nameOf = useKindName()
  const [open, setOpen] = useState(false)
  const { filter: current, change, on, day } = filter
  const active = tags.filter((tag) => tag.archived_at === null)

  const flip = <Item,>(list: readonly Item[], item: Item, ticked: boolean): Item[] => (ticked ? [...list, item] : list.filter((one) => one !== item))
  const set = (patch: Partial<CardFilter>): void => { change({ ...current, ...patch }) }

  return (
    <>
      <IconButton
        icon="filter"
        label={words.button}
        hint={words.hint}
        aria-expanded={open}
        data-card-filter={on ? 'on' : 'off'}
        onClick={() => { setOpen((was) => !was) }}
        // An icon since UX-10A item 3 (D-1015); while on, it still says so beside the glyph — the dot and «N از M».
        badge={on && <>
          <span className={styles.dot} aria-hidden="true" />
          {day !== null && <span className={`${styles.count} tabular`} data-filter-count>{words.count(day.shown.length, day.total)}</span>}
        </>}
      />
      {open && (
        <BelowBar>
          <div className={styles.panel} data-filter-panel onKeyDown={(event) => { if (event.key === 'Escape') setOpen(false) }}>
            <fieldset className={styles.group}>
              <legend className={styles.legend}>{words.kinds}</legend>
              {CARD_KIND_LIST.map((kind) => (
                <label key={kind.id} className={styles.tick} style={{ '--kind-accent': `var(--${kind.accent})` } as CSSProperties}>
                  <input type="checkbox" checked={current.kinds.includes(kind.id)} data-filter-kind={kind.id}
                    onChange={(event) => { set({ kinds: flip<CardKindId>(current.kinds, kind.id, event.target.checked) }) }} />
                  <bdi dir="auto" className={styles.hashtag}>{nameOf(kind.id)}</bdi>
                </label>
              ))}
            </fieldset>
            <fieldset className={styles.group}>
              <legend className={styles.legend}>{words.tags}</legend>
              {active.map((tag) => (
                <label key={tag.id} className={styles.tick}>
                  <input type="checkbox" checked={current.tags.includes(tag.id)} data-filter-tag={tag.name}
                    onChange={(event) => { set({ tags: flip(current.tags, tag.id, event.target.checked) }) }} />
                  <bdi dir="auto">{tagLabel(tag)}</bdi>
                </label>
              ))}
              <label className={styles.tick}>
                <input type="checkbox" checked={current.untagged} data-filter-untagged onChange={(event) => { set({ untagged: event.target.checked }) }} />
                {words.untagged}
              </label>
            </fieldset>
            <fieldset className={styles.group}>
              <label className={styles.tick}>
                <input type="checkbox" checked={current.starred} data-filter-starred onChange={(event) => { set({ starred: event.target.checked }) }} />
                {words.starred}
              </label>
            </fieldset>
            <Button variant="ghost" size="sm" disabled={!on} data-filter-clear onClick={() => { change(EMPTY_FILTER) }}>
              {words.clear}
            </Button>
          </div>
        </BelowBar>
      )}
    </>
  )
}

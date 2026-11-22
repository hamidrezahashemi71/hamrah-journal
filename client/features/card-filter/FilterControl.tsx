import { useCallback, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'

import { CARD_KIND_LIST } from '../../../shared/card-kinds/index.ts'
import type { CardKindId } from '../../../shared/card-kinds/types.ts'
import { tagLabel, type Tag } from '../../../shared/schemas/tag.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { BelowBar, Button, focusIsWithin, IconButton, useDismiss, type DismissedBy } from '../../design/index.ts'
import { useKindName } from '../cards/kinds/index.ts'
import { EMPTY_FILTER, onlyChoice, type CardFilter, type FilterChoice } from './filter.ts'
import { FILTER_WORDS } from './locale/index.ts'
import type { DayFilter } from './useCardFilter.ts'
import styles from './Filter.module.css'

/**
 * **«فیلتر» beside the fold buttons** (FIELD-1D, D-598): a quiet button in the day's bar, and its panel of choices below
 * the bar (`BelowBar`, D-369) — the kinds and «پلن‌های فعال» (UX-11 item 9), his active tags with «بدون برچسب», and
 * «ستاره‌دار». While a filter is on the button carries a dot and «N از M»; «پاک کردن فیلتر» ends it. The kinds are the
 * registry's, by their own names (UX-11 item 5) — never named here.
 *
 * **How it closes** (UX-11 item 10, his ruling (c), D-1070): each choice is a box and a name. The box adds or takes it
 * away and the panel stays, for a second choice; the name keeps that choice alone and closes the panel, the focus back
 * on «فیلتر». Esc, wherever the focus is, and a press outside close it too.
 */
export function FilterControl({ filter, tags }: { filter: DayFilter; tags: readonly Tag[] }) {
  const words = useWords(FILTER_WORDS)
  const nameOf = useKindName()
  const [open, setOpen] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const inside = useMemo(() => [trigger, panel], [])
  const { filter: current, change, on, day } = filter
  const active = tags.filter((tag) => tag.archived_at === null)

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

  const flip = <Item,>(list: readonly Item[], item: Item, ticked: boolean): Item[] => (ticked ? [...list, item] : list.filter((one) => one !== item))
  const set = (patch: Partial<CardFilter>): void => { change({ ...current, ...patch }) }
  const only = (choice: FilterChoice): void => {
    change(onlyChoice(choice))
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
        // An icon since UX-10A item 3 (D-1015); while on, it still says so beside the glyph — the dot and «N از M».
        badge={on && <>
          <span className={styles.dot} aria-hidden="true" />
          {day !== null && <span className={`${styles.count} tabular`} data-filter-count>{words.count(day.shown.length, day.total)}</span>}
        </>}
      />
      {open && (
        <BelowBar>
          <div ref={panel} className={styles.panel} data-filter-panel>
            <fieldset className={styles.group}>
              <legend className={styles.legend}>{words.kinds}</legend>
              {CARD_KIND_LIST.map((kind) => (
                <Choice key={kind.id} name={nameOf(kind.id)} onlyLabel={words.only(nameOf(kind.id))} checked={current.kinds.includes(kind.id)}
                  accent={kind.accent} marker={{ 'data-filter-kind': kind.id }}
                  onTick={(ticked) => { set({ kinds: flip<CardKindId>(current.kinds, kind.id, ticked) }) }} onOnly={() => { only({ of: 'kinds', id: kind.id }) }}>
                  <bdi dir="auto" className={styles.hashtag}>{nameOf(kind.id)}</bdi>
                </Choice>
              ))}
              <Choice name={words.openPlans} onlyLabel={words.only(words.openPlans)} checked={current.openPlans} marker={{ 'data-filter-open-plans': true }}
                onTick={(ticked) => { set({ openPlans: ticked }) }} onOnly={() => { only({ of: 'openPlans' }) }}>
                {words.openPlans}
              </Choice>
            </fieldset>
            <fieldset className={styles.group}>
              <legend className={styles.legend}>{words.tags}</legend>
              {active.map((tag) => (
                <Choice key={tag.id} name={tagLabel(tag)} onlyLabel={words.only(tagLabel(tag))} checked={current.tags.includes(tag.id)} marker={{ 'data-filter-tag': tag.name }}
                  onTick={(ticked) => { set({ tags: flip(current.tags, tag.id, ticked) }) }} onOnly={() => { only({ of: 'tags', id: tag.id }) }}>
                  <bdi dir="auto">{tagLabel(tag)}</bdi>
                </Choice>
              ))}
              <Choice name={words.untagged} onlyLabel={words.only(words.untagged)} checked={current.untagged} marker={{ 'data-filter-untagged': true }}
                onTick={(ticked) => { set({ untagged: ticked }) }} onOnly={() => { only({ of: 'untagged' }) }}>
                {words.untagged}
              </Choice>
            </fieldset>
            <fieldset className={styles.group}>
              <Choice name={words.starred} onlyLabel={words.only(words.starred)} checked={current.starred} marker={{ 'data-filter-starred': true }}
                onTick={(ticked) => { set({ starred: ticked }) }} onOnly={() => { only({ of: 'starred' }) }}>
                {words.starred}
              </Choice>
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

/**
 * One choice: its box (named by the choice, `marker` on it for the specs, as the ticks always carried) and its name, a
 * press of its own — «فقط …» aloud, the visible name inside it (label in name).
 */
function Choice({ name, onlyLabel, checked, accent, marker, onTick, onOnly, children }: {
  name: string
  onlyLabel: string
  checked: boolean
  accent?: string
  marker: Readonly<Record<`data-${string}`, string | true>>
  onTick: (ticked: boolean) => void
  onOnly: () => void
  children: ReactNode
}) {
  return (
    <span className={styles.tick} style={accent === undefined ? undefined : ({ '--kind-accent': `var(--${accent})` } as CSSProperties)}>
      <input type="checkbox" checked={checked} aria-label={name} {...marker} onChange={(event) => { onTick(event.target.checked) }} />
      <button type="button" className={styles.name} aria-label={onlyLabel} data-filter-only onClick={onOnly}>{children}</button>
    </span>
  )
}

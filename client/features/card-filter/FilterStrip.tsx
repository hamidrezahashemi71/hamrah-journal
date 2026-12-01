import { useState, type CSSProperties, type ReactNode, type Ref } from 'react'

import { CARD_KIND_LIST } from '../../../shared/card-kinds/index.ts'
import type { CardKindId } from '../../../shared/card-kinds/types.ts'
import { tagLabel, type Tag } from '../../../shared/schemas/tag.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Button } from '../../design/index.ts'
import { EMPTY_FILTER, isFilterOn, onlyChoice, type CardFilter } from './filter.ts'
import { opensOnTags } from './filterLine.ts'
import { FILTER_WORDS } from './locale/index.ts'
import styles from './Filter.module.css'

/**
 * **The filter's strip** (UX-12 item 9, his rulings (a) and (b) of 2026-11-23 14:51; D-1110, amending D-1070): two rows of chips — the
 * kinds (the registry's, by their own names — none is named here), «پلن‌های فعال», «ستاره‌دار» — and his tags, with «بدون برچسب»,
 * behind one press that says how many there are; that press is not a choice, and it opens by itself only when a tag is chosen.
 * Each chip is D-1070's pair: a box that adds or takes the choice away, a name that keeps it alone («فقط …» aloud). «پاک کردن
 * فیلتر» is there only while a filter is on. **Every choice is one: the caller closes the strip on it.**
 */
export function FilterStrip({ ref, filter, tags, nameOf, onChoose }: {
  readonly ref: Ref<HTMLDivElement>
  readonly filter: CardFilter
  /** His active tags. */
  readonly tags: readonly Tag[]
  /** A kind's name in the language in force. */
  readonly nameOf: (kind: CardKindId) => string
  readonly onChoose: (next: CardFilter) => void
}) {
  const words = useWords(FILTER_WORDS)
  const [tagsShown, setTagsShown] = useState(() => opensOnTags(filter))
  const flip = <Item,>(list: readonly Item[], item: Item, ticked: boolean): Item[] => (ticked ? [...list, item] : list.filter((one) => one !== item))
  const set = (patch: Partial<CardFilter>): void => { onChoose({ ...filter, ...patch }) }

  return (
    <div ref={ref} className={styles.strip} data-filter-panel>
      <div role="group" aria-label={words.kinds} className={styles.group}>
        {CARD_KIND_LIST.map((kind) => (
          <Choice key={kind.id} name={nameOf(kind.id)} onlyLabel={words.only(nameOf(kind.id))} checked={filter.kinds.includes(kind.id)}
            accent={kind.accent} marker={{ 'data-filter-kind': kind.id }}
            onTick={(ticked) => { set({ kinds: flip<CardKindId>(filter.kinds, kind.id, ticked) }) }} onOnly={() => { onChoose(onlyChoice({ of: 'kinds', id: kind.id })) }}>
            <bdi dir="auto" className={styles.hashtag}>{nameOf(kind.id)}</bdi>
          </Choice>
        ))}
        <Choice name={words.openPlans} onlyLabel={words.only(words.openPlans)} checked={filter.openPlans} marker={{ 'data-filter-open-plans': true }}
          onTick={(ticked) => { set({ openPlans: ticked }) }} onOnly={() => { onChoose(onlyChoice({ of: 'openPlans' })) }}>
          {words.openPlans}
        </Choice>
      </div>
      <Choice name={words.starred} onlyLabel={words.only(words.starred)} checked={filter.starred} marker={{ 'data-filter-starred': true }}
        onTick={(ticked) => { set({ starred: ticked }) }} onOnly={() => { onChoose(onlyChoice({ of: 'starred' })) }}>
        {words.starred}
      </Choice>
      <Button variant="ghost" size="sm" aria-expanded={tagsShown} data-filter-tags onClick={() => { setTagsShown((was) => !was) }}>
        {words.tagsPress(tags.length)} <span aria-hidden="true">{tagsShown ? '▴' : '▾'}</span>
      </Button>
      {tagsShown && (
        <div role="group" aria-label={words.tags} className={styles.group}>
          {tags.map((tag) => (
            <Choice key={tag.id} name={tagLabel(tag)} onlyLabel={words.only(tagLabel(tag))} checked={filter.tags.includes(tag.id)} marker={{ 'data-filter-tag': tag.name }}
              onTick={(ticked) => { set({ tags: flip(filter.tags, tag.id, ticked) }) }} onOnly={() => { onChoose(onlyChoice({ of: 'tags', id: tag.id })) }}>
              <bdi dir="auto">{tagLabel(tag)}</bdi>
            </Choice>
          ))}
          <Choice name={words.untagged} onlyLabel={words.only(words.untagged)} checked={filter.untagged} marker={{ 'data-filter-untagged': true }}
            onTick={(ticked) => { set({ untagged: ticked }) }} onOnly={() => { onChoose(onlyChoice({ of: 'untagged' })) }}>
            {words.untagged}
          </Choice>
        </div>
      )}
      {isFilterOn(filter) && (
        <Button variant="ghost" size="sm" data-filter-clear onClick={() => { onChoose(EMPTY_FILTER) }}>
          {words.clear}
        </Button>
      )}
    </div>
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
      <input type="checkbox" className={styles.box} checked={checked} aria-label={name} {...marker} onChange={(event) => { onTick(event.target.checked) }} />
      <button type="button" className={styles.name} aria-label={onlyLabel} data-filter-only onClick={onOnly}>{children}</button>
    </span>
  )
}

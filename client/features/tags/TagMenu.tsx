import { Fragment, useState, type ReactNode } from 'react'

import { tagLabel } from '../../../shared/schemas/tag.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { routeToHash } from '../../app/routes.ts'
import {
  HeaderMenu, HeaderMenuCheck, HeaderMenuLabel, HeaderMenuLink, HeaderMenuList, HeaderMenuNote, HeaderMenuSearch, HeaderMenuSeparator,
  useHeaderMenuClose, useToast,
} from '../../design/index.ts'
import { setCardTags } from './api.ts'
import { useDayTags } from './dayTags.ts'
import { TAG_WORDS } from './locale/index.ts'
import { enterRow, tagRows, type TagSection } from './tagRows.ts'

/**
 * **His tags, ticked on and off, in a «…» menu** — a card's header (FIELD-1D; the owner's plan-dialog ruling, D-595) and a
 * lesson's row and form (TAG-2, D-1084): one component. Each section's active tags, and any archived one the thing
 * already carries, marked «بایگانی‌شده» — so it can be taken off and never put on another (the server says the same).
 * Each pick hands `onChange` the whole new set and **closes the menu** (UX-13 item 1, his ruling — one tag a visit); a
 * search box above them, always, and the tags four rows high, ticked first (`TagRows`); a section that offers nothing
 * says where to make tags. `more` is another feature's section after his tags — where the card is drawn under (LIVE-1
 * AMENDMENT A) — and `first` one before them: a #plan's «تکثیر», the menu's first entry by his ruling (PLAN-DUP-1).
 */
export function TagPicker({ label, sections, carried, onChange, first, more }: {
  label: string
  sections: readonly TagSection[]
  carried: readonly string[]
  onChange: (next: readonly string[]) => void
  first?: ReactNode
  more?: ReactNode
}) {
  const words = useWords(TAG_WORDS)
  // The next set is always built from what the thing carries — never from the rows a query left in view (MINOR 6).
  const tick = (id: string, on: boolean): void => { onChange(on ? [...carried, id] : carried.filter((one) => one !== id)) }
  return (
    <HeaderMenu label={label}>
      {first}
      <TagRows sections={sections} carried={carried} onTick={tick} />
      <HeaderMenuSeparator />
      <HeaderMenuLink href={routeToHash({ name: 'settings', category: 'journal', accountId: null })}>{words.manage}</HeaderMenuLink>
      {more}
    </HeaderMenu>
  )
}

/**
 * **The box and the rows** (UX-13 item 1, D-1153) — drawn inside the open menu, so the query is gone when it closes. Enter
 * in the box ticks the row it marks (`data-enter`: the first shown, only once something is typed — `enterRow`) and closes
 * the menu as a press does; nothing matching says so in one line, and the rest of the menu stays.
 */
function TagRows({ sections, carried, onTick }: { sections: readonly TagSection[]; carried: readonly string[]; onTick: (id: string, on: boolean) => void }) {
  const words = useWords(TAG_WORDS)
  const close = useHeaderMenuClose()
  const [query, setQuery] = useState('')
  const shown = tagRows(sections, carried, query)
  const enter = enterRow(shown, query)
  const press = (): void => {
    if (enter === null) return
    onTick(enter.id, !carried.includes(enter.id))
    close()
  }
  return (
    <>
      <HeaderMenuSearch label={words.search} query={query} onQuery={setQuery} onEnter={press} />
      {shown.every(({ rows }) => rows.length === 0) && shown.some(({ offered }) => offered > 0) && <HeaderMenuNote>{words.noMatch}</HeaderMenuNote>}
      <HeaderMenuList rows={4}>
        {shown.filter(({ rows, offered }) => rows.length > 0 || offered === 0).map(({ section, rows, offered }) => (
          <Fragment key={section.key}>
            <HeaderMenuLabel>{section.heading}</HeaderMenuLabel>
            {offered === 0 && <HeaderMenuNote>{words.noTags}</HeaderMenuNote>}
            {rows.map((tag) => (
              <HeaderMenuCheck
                key={tag.id} checked={carried.includes(tag.id)} disabled={false} after="close" onChange={(on) => { onTick(tag.id, on) }}
                data-tag-option={tag.name} {...(tag.id === enter?.id ? { 'data-enter': '' } : {})}
              >
                <bdi dir="auto">{tagLabel(tag)}</bdi>
                {tag.archived_at !== null && <span> · {words.archived}</span>}
              </HeaderMenuCheck>
            ))}
          </Fragment>
        ))}
      </HeaderMenuList>
    </>
  )
}

/**
 * **A set written at each tick, as the menu shows it** — a card's (FIELD-1D) and a lesson row's (TAG-2): what he ticked
 * is held only while the stored set still says what it said then — the re-read then wins (as ★'s); a write that fails
 * drops it and says so in a toast. Answers the set to show and the tick's handler.
 */
export function useTagTicks(stored: readonly string[], save: (next: readonly string[]) => Promise<void>, toastKey: string) {
  const words = useWords(TAG_WORDS)
  const [ticked, setTicked] = useState<{ readonly from: string; readonly to: readonly string[] } | null>(null)
  const say = useToast()
  const carried = ticked !== null && ticked.from === stored.join(',') ? ticked.to : stored
  async function change(next: readonly string[]): Promise<void> {
    setTicked({ from: stored.join(','), to: next })
    try {
      await save(next)
    } catch {
      setTicked(null)
      say({ key: toastKey, tone: 'error', text: words.saveError })
    }
  }
  return { carried, change: (next: readonly string[]) => { void change(next) } }
}

/**
 * **The «…» menu on every card's header: his tags** (FIELD-1D, D-595) — every tag of the card's account, in one section.
 * Each tick sends the card's whole new set at once; it is not a card edit (D-594).
 */
export function TagMenu({ cardId, first, more }: { cardId: string; first?: ReactNode; more?: ReactNode }) {
  const words = useWords(TAG_WORDS)
  const tags = useDayTags()
  const ticks = useTagTicks(tags.byCard[cardId] ?? [], async (next) => { await setCardTags(cardId, next); tags.changed() }, `card-tags-${cardId}`)
  return <TagPicker label={words.menu} sections={[{ key: 'tags', heading: words.menuTags, tags: tags.list }]} carried={ticks.carried} onChange={ticks.change} first={first} more={more} />
}

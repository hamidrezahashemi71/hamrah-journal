import { Fragment, useState, type ReactNode } from 'react'

import { tagLabel, type Tag } from '../../../shared/schemas/tag.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { routeToHash } from '../../app/routes.ts'
import { HeaderMenu, HeaderMenuCheck, HeaderMenuLabel, HeaderMenuLink, HeaderMenuNote, HeaderMenuSeparator, useToast } from '../../design/index.ts'
import { setCardTags } from './api.ts'
import { useDayTags } from './dayTags.ts'
import { TAG_WORDS } from './locale/index.ts'

/** One heading of the menu and the tags under it — a card's one list, or one account's of the journal's (TAG-2). */
export interface TagSection {
  readonly key: string
  readonly heading: string
  readonly tags: readonly Tag[]
}

/**
 * **His tags, ticked on and off, in a «…» menu** — a card's header (FIELD-1D; the owner's plan-dialog ruling, D-595) and a
 * lesson's row and form (TAG-2, D-1084): one component. Each section's active tags, and any archived one the thing
 * already carries, marked «بایگانی‌شده» — so it can be taken off and never put on another (the server says the same).
 * Each tick hands `onChange` the whole new set and leaves the menu open; a section that offers nothing says where to
 * make tags. `more` is another feature's section after his tags — where the card is drawn under (LIVE-1 AMENDMENT A) — and
 * `first` one before them: a #plan's «تکثیر», the menu's first entry by his ruling (PLAN-DUP-1).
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
  const tick = (id: string, on: boolean): void => { onChange(on ? [...carried, id] : carried.filter((one) => one !== id)) }
  return (
    <HeaderMenu label={label}>
      {first}
      {sections.map((section) => {
        const offered = section.tags.filter((tag) => tag.archived_at === null || carried.includes(tag.id))
        return (
          <Fragment key={section.key}>
            <HeaderMenuLabel>{section.heading}</HeaderMenuLabel>
            {offered.length === 0 && <HeaderMenuNote>{words.noTags}</HeaderMenuNote>}
            {offered.map((tag) => (
              <HeaderMenuCheck
                key={tag.id}
                checked={carried.includes(tag.id)}
                disabled={false}
                after="stay"
                onChange={(on) => { tick(tag.id, on) }}
                data-tag-option={tag.name}
              >
                <bdi dir="auto">{tagLabel(tag)}</bdi>
                {tag.archived_at !== null && <span> · {words.archived}</span>}
              </HeaderMenuCheck>
            ))}
          </Fragment>
        )
      })}
      <HeaderMenuSeparator />
      <HeaderMenuLink href={routeToHash({ name: 'settings', category: 'journal', accountId: null })}>{words.manage}</HeaderMenuLink>
      {more}
    </HeaderMenu>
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

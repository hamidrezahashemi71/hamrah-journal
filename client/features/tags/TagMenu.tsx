import { useState } from 'react'

import { tagLabel } from '../../../shared/schemas/tag.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { routeToHash } from '../../app/routes.ts'
import { HeaderMenu, HeaderMenuCheck, HeaderMenuLabel, HeaderMenuLink, HeaderMenuNote, HeaderMenuSeparator } from '../../design/index.ts'
import { setCardTags } from './api.ts'
import { useDayTags } from './dayTags.ts'
import { TAG_WORDS } from './locale/index.ts'

/**
 * **The «…» menu on every card's header: his tags, ticked on and off** (FIELD-1D; the owner's plan-dialog ruling, D-595).
 *
 * Every active tag of the account, and any archived one this card already carries, marked «بایگانی‌شده» — so it can be
 * taken off and never put on another (the server says the same, `setCardTags`). Each tick sends the card's whole new set
 * at once and leaves the menu open; it is not a card edit (D-594). With no tags yet, the menu says where to make them.
 */
export function TagMenu({ cardId }: { cardId: string }) {
  const words = useWords(TAG_WORDS)
  const tags = useDayTags()
  const stored = tags.byCard[cardId] ?? []
  // What he ticked, held only while the day still says what it said then: the day's re-read then wins (as ★'s).
  const [ticked, setTicked] = useState<{ readonly from: string; readonly to: readonly string[] } | null>(null)
  const [failed, setFailed] = useState(false)
  const carried = ticked !== null && ticked.from === stored.join(',') ? ticked.to : stored
  const offered = tags.list.filter((tag) => tag.archived_at === null || carried.includes(tag.id))

  async function tick(id: string, on: boolean): Promise<void> {
    const next = on ? [...carried, id] : carried.filter((one) => one !== id)
    setTicked({ from: stored.join(','), to: next })
    setFailed(false)
    try {
      await setCardTags(cardId, next)
      tags.changed()
    } catch {
      setTicked(null)
      setFailed(true)
    }
  }

  return (
    <HeaderMenu label={words.menu}>
      <HeaderMenuLabel>{words.menuTags}</HeaderMenuLabel>
      {offered.length === 0 && <HeaderMenuNote>{words.noTags}</HeaderMenuNote>}
      {offered.map((tag) => (
        <HeaderMenuCheck
          key={tag.id}
          checked={carried.includes(tag.id)}
          disabled={false}
          onChange={(on) => { void tick(tag.id, on) }}
          data-tag-option={tag.name}
        >
          <bdi dir="auto">{tagLabel(tag)}</bdi>
          {tag.archived_at !== null && <span> · {words.archived}</span>}
        </HeaderMenuCheck>
      ))}
      {failed && <HeaderMenuNote role="alert">{words.saveError}</HeaderMenuNote>}
      <HeaderMenuSeparator />
      <HeaderMenuLink href={routeToHash({ name: 'settings' })}>{words.manage}</HeaderMenuLink>
    </HeaderMenu>
  )
}

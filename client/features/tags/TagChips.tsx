import type { CSSProperties } from 'react'

import { tagLabel, type Tag } from '../../../shared/schemas/tag.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { tagsOfCard, useDayTags } from './dayTags.ts'
import { TAG_WORDS } from './locale/index.ts'
import styles from './Tags.module.css'

/**
 * **Tags as small chips** — a card's header (FIELD-1D) and a lesson's row and form (TAG-2, D-1084): one component. A
 * chip is its colour's border and dot with his words in the text colour, so it never reads as profit or loss (D-596).
 * An archived tag stays, quieter, and says so. `of` names whose chips they are, for the page's tests to find (rule 12).
 */
export function TagChipList({ tags, of }: { tags: readonly Tag[]; of: 'card' | 'lesson' }) {
  const words = useWords(TAG_WORDS)
  if (tags.length === 0) return null
  return (
    <span className={styles.chips} {...(of === 'card' ? { 'data-card-tags': true } : { 'data-lesson-tags': true })}>
      {tags.map((tag) => (
        <span
          key={tag.id}
          className={styles.chip}
          style={{ '--tag': `var(--tag-${tag.colour})` } as CSSProperties}
          data-tag={tag.name}
          data-archived={tag.archived_at === null ? undefined : ''}
          title={tag.archived_at === null ? undefined : `${tag.name} — ${words.archived}`}
        >
          <span className={styles.dot} aria-hidden="true" />
          <bdi dir="auto">{tagLabel(tag)}</bdi>
        </span>
      ))}
    </span>
  )
}

/**
 * **A card's tags in its header** (FIELD-1D) — after the meta, inside the header's truncating lead, so the header stays
 * one line and Edit and Delete never move (D-362); drawn the same on a folded card.
 */
export function TagChips({ cardId }: { cardId: string }) {
  return <TagChipList tags={tagsOfCard(useDayTags(), cardId)} of="card" />
}

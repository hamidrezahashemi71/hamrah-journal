import type { CSSProperties } from 'react'

import { tagLabel } from '../../../shared/schemas/tag.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { tagsOfCard, useDayTags } from './dayTags.ts'
import { TAG_WORDS } from './locale/index.ts'
import styles from './Tags.module.css'

/**
 * **A card's tags as small chips in its header** (FIELD-1D) — after the meta, inside the header's truncating lead, so
 * the header stays one line and Edit and Delete never move (D-362); drawn the same on a folded card. A chip is its
 * colour's border and dot with his words in the text colour, so it never reads as profit or loss (D-596). An archived
 * tag stays on the card, quieter, and says so.
 */
export function TagChips({ cardId }: { cardId: string }) {
  const words = useWords(TAG_WORDS)
  const tags = tagsOfCard(useDayTags(), cardId)
  if (tags.length === 0) return null
  return (
    <span className={styles.chips} data-card-tags>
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

import type { Card } from '../../../../shared/schemas/card.ts'
import { useWords } from '../../../app/locale/useWords.ts'
import { useSettingsLists } from '../../settings/lists.ts'
import { AUTHOR_WORDS } from './locale/index.ts'
import styles from './Author.module.css'

/**
 * **`AI`, or `AI · Claude`, on a card an AI wrote** (UX-4) — small, in the header beside the hashtag, so it shows on
 * the folded row and the open one alike. Nothing at all on a card of his own: the unmarked case is the common one,
 * and a journal is read by scanning (UX rule 9).
 *
 * `AI` is isolated left to right like a hashtag; the name runs in its own direction, since he may write it in Farsi.
 *
 * The name is the source's, read from the Settings list by the id the card holds (SET-1): renaming a source renames it
 * on every card at once. A source the list does not hold — the moment before it is read — is `AI` alone.
 */
export function AuthorBadge({ card }: { card: Pick<Card, 'author' | 'author_source_id'> }) {
  const words = useWords(AUTHOR_WORDS)
  const { sources } = useSettingsLists()
  if (card.author === null) return null
  const name = sources.find((source) => source.id === card.author_source_id)?.name ?? null

  return (
    <span className={styles.badge} data-author-badge>
      <bdi dir="ltr">{words.ai}</bdi>
      {name !== null && (
        <>
          {' · '}
          <bdi data-author-source={card.author_source_id}>{name}</bdi>
        </>
      )}
    </span>
  )
}

/** The header's `meta` for a card that may carry a badge: what the kind shows there, then the badge — or nothing. */
export function metaWithAuthor(card: Pick<Card, 'author' | 'author_source_id'>, meta: string | null): React.ReactNode {
  if (card.author === null) return meta ?? undefined
  return (
    <>
      {meta !== null && <>{meta} </>}
      <AuthorBadge card={card} />
    </>
  )
}

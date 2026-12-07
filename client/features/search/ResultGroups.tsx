import type { KeyboardEventHandler, Ref } from 'react'

import type { SearchAnswer, SearchGroup } from '../../../shared/schemas/search.ts'
import type { DateVeil } from '../../app/routes.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { useKindName } from '../cards/index.ts'
import { SEARCH_WORDS } from './locale/index.ts'
import { ResultRow } from './ResultRow.tsx'
import { foundCount, groupNameOf, hrefOf, rowDateOf, type LandingPlace } from './results.ts'
import styles from './Search.module.css'

/**
 * **What a search answered** (SEARCH-1 D9, UX rule 8; D-1177) — drawn from data alone, so `search-render.test.ts` reads it
 * as markup: too few letters said; a failed read said inline; how many were found as a `role="status"` (read aloud as it
 * changes); nothing found said with what to try next; else the groups.
 */
export function SearchResults({ answer, tooShort, error, ...groups }: {
  answer: SearchAnswer | null
  tooShort: boolean
  error: string | null
} & Omit<Parameters<typeof ResultGroups>[0], 'groups'>) {
  const words = useWords(SEARCH_WORDS)
  return (
    <>
      {tooShort && <p className={styles.quiet} data-search-too-short>{words.tooShort}</p>}
      {error !== null && <p className={styles.error} role="alert">{words.failed(error)}</p>}
      <p className={styles.count} role="status" data-search-count>{answer === null ? '' : words.count(foundCount(answer.groups))}</p>
      {answer !== null && (answer.groups.length === 0
        ? <p className={styles.quiet} data-search-none>{words.none(<bdi dir="auto">{answer.q}</bdi>)}</p>
        : <ResultGroups groups={answer.groups} {...groups} />)}
    </>
  )
}

/**
 * **The results, by group** (SEARCH-1 D4, D5, D9; D-1177): the card kinds in the registry's order — each named by the
 * registry (`useKindName`), never by a comparison here (rule 7) — then the lessons, the day reviews, the open tasks and
 * the plays, each an `<h2>` «name · total» over its rows; past its first 30, one line says so. Every row is one roving Tab
 * stop: `current` holds it, the arrows move it (`SearchPage`).
 */
export function ResultGroups({ groups, place, veil, current, onKeyDown, ref }: {
  groups: readonly SearchGroup[]
  place: LandingPlace
  veil: DateVeil
  /** The row, counted across the groups, that holds the list's Tab stop. */
  current: number
  onKeyDown: KeyboardEventHandler<HTMLDivElement>
  ref: Ref<HTMLDivElement>
}) {
  const words = useWords(SEARCH_WORDS)
  const kindName = useKindName()
  // Where each group's rows start, counted across the groups — the roving stop's index.
  const starts = groups.map((_group, index) => groups.slice(0, index).reduce((sum, before) => sum + before.items.length, 0))
  return (
    <div ref={ref} className={styles.groups} role="region" aria-label={words.results} onKeyDown={onKeyDown} data-search-results>
      {groups.map((group, index) => (
        <section key={group.kind ?? group.of} className={styles.group} data-search-group={group.kind ?? group.of}>
          <h2 className={styles.heading}>{groupNameOf(group, kindName, words.group)} · <bdi dir="ltr">{group.total}</bdi></h2>
          <ul className={styles.rows}>
            {group.items.map((item, row) => (
              <ResultRow key={item.id} item={item} date={rowDateOf(item, veil)} href={hrefOf(group.of, item, place, veil)}
                timed={group.of === 'card'} current={(starts[index] ?? 0) + row === current} />
            ))}
          </ul>
          {group.total > group.items.length && <p className={styles.faint} data-search-capped>{words.capped(group.items.length, group.total)}</p>}
        </section>
      ))}
    </div>
  )
}

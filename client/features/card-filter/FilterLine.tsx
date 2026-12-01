import { Fragment } from 'react'

import type { CardKindId } from '../../../shared/card-kinds/types.ts'
import type { Tag } from '../../../shared/schemas/tag.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Button } from '../../design/index.ts'
import type { CardFilter, FilteredDay } from './filter.ts'
import { filterNames } from './filterLine.ts'
import { FILTER_WORDS } from './locale/index.ts'
import styles from './Filter.module.css'

/**
 * **«فیلتر: پلن · پلن‌های فعال — 3 از 14 ✕»** (UX-12 item 9, his ruling (c) of 2026-11-23 14:51; D-1110) — drawn only while a filter is on,
 * as a row of its own at the foot of the sticky day bar, so it stays in view as the cards scroll and an unfiltered day's bar is
 * no taller than it was: he never reads a filtered day without knowing it. Its names are clipped before «N از M» and × are.
 */
export function FilterLine({ filter, tags, day, nameOf, onClear }: {
  readonly filter: CardFilter
  readonly tags: readonly Tag[]
  readonly day: FilteredDay | null
  /** A kind's name in the language in force. */
  readonly nameOf: (kind: CardKindId) => string
  readonly onClear: () => void
}) {
  const words = useWords(FILTER_WORDS)
  const names = filterNames(filter, tags, words, nameOf)
  return (
    <div className={styles.line} data-filter-line>
      <span className={styles.names} title={names.join(' · ')}>
        {words.lineLead} {names.map((name, index) => <Fragment key={`${String(index)} ${name}`}>{index > 0 && ' · '}<bdi dir="auto">{name}</bdi></Fragment>)}
      </span>
      {day !== null && <span className={`${styles.count} tabular`} data-filter-count>{words.count(day.shown.length, day.total)}</span>}
      <Button variant="ghost" size="sm" aria-label={words.clear} title={words.clear} data-filter-line-clear onClick={onClear}>×</Button>
    </div>
  )
}

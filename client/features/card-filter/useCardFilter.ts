import { useState } from 'react'

import type { DayView } from '../journal/api.ts'
import { baselineReady, filterDay, isFilterOn, signatureUnder, type CardFilter, type FilteredDay } from './filter.ts'
import { readCardFilter, writeCardFilter } from './storage.ts'

/**
 * **The day's filter, held for the day panel** (FIELD-1D, D-598): read from this browser per account, written on every
 * change, kept across day navigation — it is the account's, not a day's. Held by `DayPanel`, not `MonthPage`, which
 * sits at its line ceiling.
 *
 * **The baseline**: what the day's cards looked like when the day or the filter last changed. A card that differs from
 * it — created, saved, tagged or starred since — stays drawn though it does not match (plan dialog Q3). Taken as soon as
 * the day's own read is here; until then nothing is kept. React's own pattern for state that follows a prop: set during
 * render, which React applies before the screen is painted.
 */
export interface DayFilter {
  readonly filter: CardFilter
  readonly change: (next: CardFilter) => void
  readonly on: boolean
  /** Null while there is no day read at all. */
  readonly day: FilteredDay | null
}

const NONE_OPEN: ReadonlySet<string> = new Set()

interface Baseline {
  readonly key: string
  readonly signatures: ReadonlyMap<string, string>
}

/**
 * `open`: the ids of the account's open plans — the page's one open-plans read, which «پلن‌های فعال» asks (UX-11 item 9);
 * null while it is not here. While that choice is asked, the baseline waits for it too: taken over an unread set, a plan
 * he then let go of would read unchanged and vanish instead of staying, faint (D-1070, the review's finding).
 */
export function useCardFilter(accountId: string, day: string | null, view: DayView | null, open: ReadonlySet<string> | null): DayFilter {
  const [held, setHeld] = useState(() => ({ accountId, filter: readCardFilter(accountId) }))
  if (held.accountId !== accountId) setHeld({ accountId, filter: readCardFilter(accountId) })
  const filter = held.accountId === accountId ? held.filter : readCardFilter(accountId)

  const tags = view?.tags ?? {}
  const arrived = view !== null && view.day === day && baselineReady(filter, open)
  const openIds = open ?? NONE_OPEN
  const key = `${accountId}|${day ?? ''}|${JSON.stringify(filter)}`
  const [baseline, setBaseline] = useState<Baseline | null>(null)
  if (arrived && baseline?.key !== key) {
    setBaseline({ key, signatures: new Map(view.cards.map((card) => [card.id, signatureUnder(card, tags[card.id] ?? [], filter, openIds)])) })
  }

  const change = (next: CardFilter): void => {
    setHeld({ accountId, filter: next })
    writeCardFilter(accountId, next)
  }
  const active = (view?.tag_list ?? []).filter((tag) => tag.archived_at === null).map((tag) => tag.id)
  return {
    filter,
    change,
    on: isFilterOn(filter),
    // Filtered whatever day it holds; only this day's own read, once its baseline is taken, keeps anything.
    day: view === null ? null : filterDay(view.cards, tags, filter, active, arrived && baseline?.key === key ? baseline.signatures : null, openIds),
  }
}

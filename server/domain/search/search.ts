import { CARD_KIND_LIST, type CardKindId } from '../../../shared/card-kinds/index.ts'
import { refsIn } from '../../../shared/card-ref/ref.ts'
import { matchItem, type Haystack } from '../../../shared/search/match.ts'
import { hasTerms, type SearchTerms } from '../../../shared/search/terms.ts'
import { SEARCH_GROUP_MOST, type SearchGroup, type SearchItem, type SearchSource } from '../../../shared/schemas/search.ts'
import type { SearchableCard, SearchableReview, SearchSources } from '../../repository/search-reads.ts'
import { snippetOf } from './snippet.ts'

/**
 * **The played instant and its day, under the simulator** (D6): nothing after them is found. Both null in his journal.
 * Instants are compared by `Date.parse`, never as strings — their offsets differ.
 */
export interface SearchCut {
  readonly until: string | null
  readonly untilDay: string | null
}

export const NO_CUT: SearchCut = { until: null, untilDay: null }

const after = (instant: string, until: string | null): boolean => until !== null && Date.parse(instant) > Date.parse(until)
const dayAfter = (day: string, untilDay: string | null): boolean => untilDay !== null && day > untilDay

/**
 * A card is past the cut by when it happened, when it was written, or the day it is filed under (a seek back, D6). Not by
 * a later edit or tag: no read of the journal cuts those, and the day page shows the edited text too (D-1175).
 */
const cardPast = (card: SearchableCard, cut: SearchCut): boolean =>
  after(card.occurred_at, cut.until) || after(card.created_at, cut.until) || dayAfter(card.day, cut.untilDay)

const reviewPast = (review: SearchableReview, cut: SearchCut): boolean => after(review.created_at, cut.until) || dayAfter(review.day, cut.untilDay)

const present = (values: readonly (string | null)[]): string[] => values.filter((value): value is string => value !== null && value !== '')

/** Between a review's three answers: «·», which no fold removes, so no term spans two of them. */
const ANSWERS_JOINED = ' · '

/** What a row carries besides its snippet — an explicit projection, never a spread source (D13). */
type RowFields = Omit<SearchItem, 'text' | 'marks'>

const NO_ROW = { day: null, at: null, ref: null, symbol: null, tags: [], exact: false, state: null } satisfies Omit<RowFields, 'id'>

/** The item's row when it matches every term: its fields, and its snippet with the marks (D12). */
function rowOf(fields: RowFields, haystack: Haystack, terms: SearchTerms): SearchItem | null {
  const found = matchItem(haystack, terms)
  if (!found.matched) return null
  const snippet = snippetOf(haystack.text, found.ranges)
  return { ...fields, text: snippet.text, marks: [...snippet.marks] }
}

/**
 * D5: the first 30 in the source's order and how many matched — the card he named by its own ref first (D3). An empty
 * group is none.
 */
function groupOf(of: SearchSource, kind: CardKindId | null, rows: readonly SearchItem[]): SearchGroup | null {
  if (rows.length === 0) return null
  const items = [...rows.filter((row) => row.exact), ...rows.filter((row) => !row.exact)]
  return { of, kind, total: items.length, items: items.slice(0, SEARCH_GROUP_MOST) }
}

/** The matched cards by kind, each list newest first as read. */
function cardRows(sources: SearchSources, terms: SearchTerms, cut: SearchCut): Map<CardKindId, SearchItem[]> {
  const byKind = new Map<CardKindId, SearchItem[]>()
  for (const card of sources.cards) {
    if (cardPast(card, cut)) continue
    const tags = sources.cardTags.get(card.id) ?? []
    const haystack: Haystack = {
      text: card.body,
      // `ref` is NOT among the words — «M1» would hit `A-P5HM1` (data-integrity-reviewer M2): refs match by equality only.
      fields: present([card.symbol, card.analysis_symbol, card.timeframe, card.scenario_label, card.structural_cancel_reason]),
      tags,
      refs: present([card.ref, ...refsIn(card.body)]),
    }
    const row = rowOf({
      id: card.id, day: card.day, at: card.occurred_at, ref: card.ref, symbol: card.symbol ?? card.analysis_symbol,
      tags: [...tags], exact: card.ref !== null && terms.refs.includes(card.ref), state: null,
    }, haystack, terms)
    if (row !== null) byKind.set(card.kind, [...(byKind.get(card.kind) ?? []), row])
  }
  return byKind
}

/** The journal's own sources: its lessons, the account's day reviews, the open tasks, the plays. */
function otherRows(sources: SearchSources, terms: SearchTerms, cut: SearchCut): Record<Exclude<SearchSource, 'card'>, SearchItem[]> {
  const rows = <T>(items: readonly T[], one: (item: T) => SearchItem | null): SearchItem[] => items.flatMap((item) => one(item) ?? [])
  return {
    lesson: rows(sources.lessons, ({ lesson, tags }) => (after(lesson.created_at, cut.until) ? null : rowOf(
      { ...NO_ROW, id: lesson.id, tags: [...tags], state: lesson.status },
      { text: lesson.text_fa, fields: present([lesson.detail_fa, lesson.mentor, lesson.source_ref]), tags, refs: refsIn(`${lesson.text_fa} ${lesson.detail_fa ?? ''}`) },
      terms,
    ))),
    review: rows(sources.reviews, (review) => {
      if (reviewPast(review, cut)) return null
      const text = present([review.best, review.mistake, review.tomorrow]).join(ANSWERS_JOINED)
      return rowOf({ ...NO_ROW, id: review.id, day: review.day }, { text, fields: [], tags: [], refs: refsIn(text) }, terms)
    }),
    wait: rows(sources.waits, (task) => rowOf(
      { ...NO_ROW, id: task.id },
      { text: task.title, fields: present([task.note]), tags: [], refs: refsIn(`${task.title} ${task.note}`) },
      terms,
    )),
    play: rows(sources.plays, (play) => rowOf(
      { ...NO_ROW, id: play.id, state: play.retired_at === null ? null : 'RETIRED' },
      { text: play.name ?? '', fields: present([play.version, play.description]), tags: [], refs: refsIn(play.description) },
      terms,
    )),
  }
}

/**
 * **One search of the journal** (SEARCH-1 commit 2, D3–D6, D12–D13; D-1175) — pure. The account's cards grouped by kind in
 * the registry's order (no kind is named here: rule 7), then the lessons, the account's day reviews, the open wait-list
 * tasks and the plays; an empty group is left out. Every term must match; each group's first 30, and its total.
 */
export function searchJournal(sources: SearchSources, terms: SearchTerms, cut: SearchCut): SearchGroup[] {
  if (!hasTerms(terms)) return []
  const cards = cardRows(sources, terms, cut)
  const other = otherRows(sources, terms, cut)
  return [
    ...CARD_KIND_LIST.map((kind) => groupOf('card', kind.id, cards.get(kind.id) ?? [])),
    groupOf('lesson', null, other.lesson),
    groupOf('review', null, other.review),
    groupOf('wait', null, other.wait),
    groupOf('play', null, other.play),
  ].filter((group): group is SearchGroup => group !== null)
}

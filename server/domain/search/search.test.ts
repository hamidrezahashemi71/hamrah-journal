import { describe, expect, it } from 'vitest'

import { CARD_KIND_LIST } from '../../../shared/card-kinds/index.ts'
import type { Lesson } from '../../../shared/schemas/lesson.ts'
import { SearchAnswerSchema } from '../../../shared/schemas/search.ts'
import type { SetupInUse } from '../../../shared/schemas/setup.ts'
import type { WaitTask } from '../../../shared/schemas/wait-task.ts'
import { searchTermsOf } from '../../../shared/search/terms.ts'
import type { SearchableCard, SearchableReview, SearchSources } from '../../repository/search-reads.ts'
import { NO_CUT, searchJournal } from './search.ts'

/**
 * **One search of the journal, pure** (SEARCH-1 commit 2; D-1175). The read and the route are
 * `server/http/search-routes.integration.test.ts`'; here the rule over sources built by hand.
 */
let sequence = 0
const id = (): string => `00000000-0000-4000-8000-${String(++sequence).padStart(12, '0')}`

const card = (over: Partial<SearchableCard> = {}): SearchableCard => ({
  id: id(), kind: 'NOTE', day: '2026-11-20', occurred_at: '2026-11-20T10:00:00+03:30', created_at: '2026-11-20T10:00:00+03:30',
  ref: null, body: '', symbol: null, analysis_symbol: null, timeframe: null, scenario_label: null, structural_cancel_reason: null, ...over,
})
const review = (over: Partial<SearchableReview> = {}): SearchableReview => ({
  id: id(), day: '2026-11-20', best: '', mistake: '', tomorrow: '', created_at: '2026-11-20T23:00:00+03:30', ...over,
})
const lesson = (text: string, createdAt = '2026-11-01T10:00:00+03:30'): { lesson: Lesson; tags: string[] } => ({
  lesson: { id: id(), text_fa: text, detail_fa: null, mentor: 'Mentor', source_ref: null, status: 'ACTIVE', created_at: createdAt } as Lesson,
  tags: [],
})
const sources = (over: Partial<SearchSources> = {}): SearchSources => ({
  cards: [], cardTags: new Map(), reviews: [], lessons: [], waits: [], plays: [], ...over,
})
const search = (from: SearchSources, query: string, cut = NO_CUT) => searchJournal(from, searchTermsOf(query), cut)
const bodies = (from: SearchSources, query: string, cut = NO_CUT): string[] => search(from, query, cut).flatMap((group) => group.items.map((item) => item.text))

describe('the groups', () => {
  it('are the card kinds in the registry’s order, then lessons, reviews, tasks and plays — an empty one left out', () => {
    const kinds = [...CARD_KIND_LIST].reverse().map((kind) => card({ kind: kind.id, body: `gold ${kind.id}` }))
    const found = search(sources({
      cards: kinds,
      reviews: [review({ best: 'gold held' })],
      lessons: [lesson('gold first')],
      waits: [{ id: id(), title: 'gold alert', note: '' } as WaitTask],
      plays: [{ id: 'P1', name: 'Gold play', version: '1', description: '', retired_at: '2026-11-01T10:00:00+03:30' } as SetupInUse],
    }), 'gold')
    expect(found.map((group) => group.kind ?? group.of)).toEqual([...CARD_KIND_LIST.map((kind) => kind.id), 'lesson', 'review', 'wait', 'play'])
    expect(found.at(-1)?.items[0]?.state, 'a retired play says so').toBe('RETIRED')
    expect(search(sources({ cards: kinds }), 'silver')).toEqual([])
  })

  it('hold the newest 30 and say how many matched', () => {
    const many = Array.from({ length: 45 }, (_unused, at) => card({ body: `range ${String(at)}` }))
    const [group] = search(sources({ cards: many }), 'range')
    expect(group?.total).toBe(45)
    expect(group?.items.map((item) => item.text)).toEqual(many.slice(0, 30).map((one) => one.body))
  })

  it('put the card whose own ref he typed first, and mark it exact', () => {
    const named = card({ ref: 'N-ABCDE', body: 'the level' })
    const naming = card({ body: 'see #N-ABCDE' })
    const [group] = search(sources({ cards: [naming, named] }), '#n-abcde')
    expect(group?.items.map((item) => [item.id, item.exact])).toEqual([[named.id, true], [naming.id, false]])
  })
})

describe('what matches', () => {
  it('a ref by equality only — a clash’s longer ref is another card, and «M1» never hits a ref holding it', () => {
    const short = card({ ref: 'X-ABCDE', body: 'first' })
    const long = card({ ref: 'X-ABCDEF', body: 'second' })
    const note = card({ body: 'about #X-ABCDEF' })
    const all = sources({ cards: [short, long, note] })
    expect(search(all, 'X-ABCDE').flatMap((group) => group.items.map((item) => item.id))).toEqual([short.id])
    expect(bodies(sources({ cards: [card({ ref: 'A-P5HM1', body: 'nothing' })] }), 'M1')).toEqual([])
  })

  it('no term across two fields — a symbol and a timeframe never make one word', () => {
    const one = card({ symbol: 'EURUSD', timeframe: 'M1', body: 'quiet' })
    expect(bodies(sources({ cards: [one] }), 'sdm1')).toEqual([])
    expect(bodies(sources({ cards: [one] }), 'eurusd m1')).toEqual(['quiet'])
  })

  it('a card by its symbol alone shows the start of its text, nothing marked', () => {
    const [group] = search(sources({ cards: [card({ symbol: 'EURUSD', body: 'Range held all morning' })] }), 'eurusd')
    expect(group?.items[0]).toMatchObject({ text: 'Range held all morning', marks: [], symbol: 'EURUSD' })
  })

  it('«#x» by a tag’s name or by «#x» as written', () => {
    const tagged = card({ body: 'one' })
    const written = card({ body: 'sat out #NoTrade' })
    const found = search(sources({ cards: [tagged, written, card({ body: 'other' })], cardTags: new Map([[tagged.id, ['No trade']]]) }), '#notrade')
    expect(found[0]?.items.map((item) => item.id)).toEqual([tagged.id, written.id])
    expect(found[0]?.items[0]?.tags).toEqual(['No trade'])
  })

  it('nothing when no term is left', () => {
    expect(search(sources({ cards: [card({ body: 'a b c' })] }), 'a b')).toEqual([])
  })
})

describe('under the simulator, nothing after the played instant', () => {
  const cut = { until: '2026-11-20T12:00:00+03:30', untilDay: '2026-11-20' }

  it('drops a card that happened, was written or is filed after it — by instant, never as strings', () => {
    const before = card({ body: 'gold before' })
    const happened = card({ body: 'gold happened later', occurred_at: '2026-11-20T09:00:00Z' })
    const written = card({ body: 'gold written later', created_at: '2026-11-20T12:30:00+03:30' })
    const filed = card({ body: 'gold filed tomorrow', day: '2026-11-21' })
    expect(bodies(sources({ cards: [before, happened, written, filed] }), 'gold', cut)).toEqual(['gold before'])
  })

  it('drops a later review and a later lesson — never a play or a task', () => {
    const found = bodies(sources({
      reviews: [review({ best: 'gold early', created_at: '2026-11-20T11:00:00+03:30' }), review({ best: 'gold late', created_at: '2026-11-20T13:00:00+03:30' })],
      lessons: [lesson('gold old'), lesson('gold new', '2026-11-21T10:00:00+03:30')],
      waits: [{ id: id(), title: 'gold task', note: '' } as WaitTask],
      plays: [{ id: 'P2', name: 'Gold play', version: '1', description: '', retired_at: null, created_at: '2026-12-01T10:00:00+03:30' } as SetupInUse],
    }), 'gold', cut)
    expect(found).toEqual(['gold old', 'gold early', 'gold task', 'Gold play'])
  })
})

describe('a row', () => {
  it('carries exactly the answer’s fields — parsed strictly, no figure of a card ever in it', () => {
    const groups = search(sources({ cards: [card({ body: 'gold', ref: 'N-ABCDF', symbol: 'EURUSD' })], reviews: [review({ best: 'gold' })] }), 'gold')
    expect(SearchAnswerSchema.safeParse({ q: 'gold', groups }).success).toBe(true)
    expect(Object.keys(groups[0]?.items[0] ?? {}).sort()).toEqual(['at', 'day', 'exact', 'id', 'marks', 'ref', 'state', 'symbol', 'tags', 'text'])
  })
})

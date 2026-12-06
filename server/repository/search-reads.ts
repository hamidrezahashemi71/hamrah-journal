import { z } from 'zod'

import { CardKindIdSchema } from '../../shared/card-kinds/index.ts'
import { CardRefSchema } from '../../shared/card-ref/ref.ts'
import type { Lesson } from '../../shared/schemas/lesson.ts'
import { IdSchema, IsoInstantSchema, LocalDaySchema } from '../../shared/schemas/primitives.ts'
import type { SetupInUse } from '../../shared/schemas/setup.ts'
import type { WaitTask } from '../../shared/schemas/wait-task.ts'
import type { Db } from '../db/connection.ts'
import { visible } from './card-visibility.ts'
import { readLessonTags } from './lesson-tags.ts'
import { listLessons } from './lessons.ts'
import { listSetups } from './setups.ts'
import { listWaitTasks } from './wait-tasks.ts'

/**
 * **What the journal's search reads** (SEARCH-1 commit 2, D4; D-1175) — read-only, every source inside ONE transaction, so
 * one answer is one snapshot of the journal (data-integrity-reviewer m7). No index (D15): the account's cards are read
 * whole and matched in the domain; the trigger for one is in the D-row.
 */

/** A card as the search reads it: the columns it matches on and draws, nothing else — never a figure (D13). */
const SearchableCardSchema = z.strictObject({
  id: IdSchema,
  kind: CardKindIdSchema,
  day: LocalDaySchema,
  occurred_at: IsoInstantSchema,
  created_at: IsoInstantSchema,
  ref: CardRefSchema.nullable(),
  body: z.string(),
  symbol: z.string().nullable(),
  analysis_symbol: z.string().nullable(),
  timeframe: z.string().nullable(),
  scenario_label: z.string().nullable(),
  structural_cancel_reason: z.string().nullable(),
})
export type SearchableCard = z.infer<typeof SearchableCardSchema>

const SearchableReviewSchema = z.strictObject({
  id: IdSchema,
  day: LocalDaySchema,
  best: z.string(),
  mistake: z.string(),
  tomorrow: z.string(),
  created_at: IsoInstantSchema,
})
export type SearchableReview = z.infer<typeof SearchableReviewSchema>

/** Everything one search reads. */
export interface SearchSources {
  /** The account's live cards — the bin, and a #live whose trade is in it, never (`visible('live')`) — newest first. */
  readonly cards: readonly SearchableCard[]
  /** Each of those cards' tag names, in the journal's order. */
  readonly cardTags: ReadonlyMap<string, readonly string[]>
  /** The account's day reviews, newest day first. */
  readonly reviews: readonly SearchableReview[]
  /** Every lesson not deleted (the journal's library), newest first, each with its tags' names — any account's (TAG-2). */
  readonly lessons: readonly { readonly lesson: Lesson; readonly tags: readonly string[] }[]
  /** The open wait-list tasks, read exactly as the box reads them (any account — no press writes an account's own yet). */
  readonly waits: readonly WaitTask[]
  /** The plays, by name — "no setup" left out. */
  readonly plays: readonly SetupInUse[]
}

/** Newest first: `card-columns.ts`' `ORDER`, every key reversed. */
const NEWEST_FIRST = "ORDER BY unixepoch(occurred_at, 'subsec') DESC, sort_index DESC, id DESC"

const CARD_COLUMNS = 'id, kind, day, occurred_at, created_at, ref, body, symbol, analysis_symbol, timeframe, scenario_label, structural_cancel_reason'

/** `day` — the played day under the SIM veil (D6): that day's cards alone. */
function searchableCardsOf(db: Db, accountId: string, day: string | null): SearchableCard[] {
  const onDay = day === null ? '' : 'AND day = @day'
  return db
    .prepare(`SELECT ${CARD_COLUMNS} FROM cards WHERE account_id = @accountId AND ${visible('live')} ${onDay} ${NEWEST_FIRST}`)
    .all({ accountId, ...(day === null ? {} : { day }) })
    .map((row) => SearchableCardSchema.parse(row))
}

/**
 * **Every live card's tag names by ONE join** — never one placeholder per card (`listTagIdsByCards`), which SQLite refuses
 * past 32,766 variables: ≈ 3.5 years at his pace, sooner for an imported account (data-integrity-reviewer M1). One mention
 * of `cards`, one `visible(...)`.
 */
function cardTagNamesOf(db: Db, accountId: string, day: string | null): Map<string, string[]> {
  const onDay = day === null ? '' : 'AND c.day = @day'
  const rows = db
    .prepare(
      `SELECT ct.card_id, t.name FROM card_tags ct
         JOIN cards c ON c.id = ct.card_id
         JOIN tags t ON t.id = ct.tag_id AND t.account_id = c.account_id
        WHERE c.account_id = @accountId AND ${visible('live', 'c')} ${onDay}
        ORDER BY ct.card_id, t.sort_order, t.id`,
    )
    .all({ accountId, ...(day === null ? {} : { day }) }) as { card_id: string; name: string }[]
  const byCard = new Map<string, string[]>()
  for (const row of rows) byCard.set(row.card_id, [...(byCard.get(row.card_id) ?? []), row.name])
  return byCard
}

/** The account's day reviews — `day-reviews.ts` untouched; this is the search's own read (D4). */
function searchableReviewsOf(db: Db, accountId: string, day: string | null): SearchableReview[] {
  const onDay = day === null ? '' : 'AND day = @day'
  return db
    .prepare(`SELECT id, day, best, mistake, tomorrow, created_at FROM day_reviews WHERE account_id = @accountId ${onDay} ORDER BY day DESC, id`)
    .all({ accountId, ...(day === null ? {} : { day }) })
    .map((row) => SearchableReviewSchema.parse(row))
}

/** Every source of one search, as one snapshot. Writes nothing. */
export function readSearchSources(db: Db, accountId: string, day: string | null): SearchSources {
  return db.transaction((): SearchSources => {
    const lessonTags = readLessonTags(db)
    const tagNames = new Map(lessonTags.list.map((tag) => [tag.id, tag.name]))
    return {
      cards: searchableCardsOf(db, accountId, day),
      cardTags: cardTagNamesOf(db, accountId, day),
      reviews: searchableReviewsOf(db, accountId, day),
      lessons: listLessons(db).map((lesson) => ({
        lesson,
        tags: (lessonTags.by_lesson[lesson.id] ?? []).flatMap((id) => tagNames.get(id) ?? []),
      })),
      waits: listWaitTasks(db),
      plays: listSetups(db).filter((play) => play.name !== null),
    }
  })()
}

import path from 'node:path'

import { definitionFor } from '../../shared/instrument-definition.ts'
import type { Account } from '../../shared/schemas/account.ts'
import type { DayFacts, ExportAnswer } from '../../shared/schemas/day-review.ts'
import type { JournalInstance } from '../../shared/sim/instance.ts'
import { tagLabel } from '../../shared/schemas/tag.ts'
import { answersOf } from '../../shared/schemas/trade-context.ts'
import { tradeStamps } from '../../shared/trade-stamps/stamps.ts'
import { localDateTime } from '../../shared/time.ts'
import type { Db } from '../db/connection.ts'
import { tradesCsv, type CsvTrade } from '../domain/day-export/csv.ts'
import { dayMarkdown, type DayExport } from '../domain/day-export/markdown.ts'
import { dayTradeRows } from '../domain/day-export/trade-rows.ts'
import { daysBetween, folderOf, maskLogin, nameWithoutLogin } from '../domain/day-export/names.ts'
import { dayFacts, factsDiffer } from '../domain/day-review/facts.ts'
import { writeDayPackage, type PackageImage } from '../export/write-package.ts'
import { listAccounts } from '../repository/accounts.ts'
import { partsOfPositions } from '../repository/executor-parts.ts'
import { listImagesByCards } from '../repository/card-images.ts'
import { listRevisions } from '../repository/card-revisions.ts'
import { getAiThread, listAiMessages } from '../repository/ai-threads.ts'
import { getDayReview, listSnapshots } from '../repository/day-reviews.ts'
import { listTagIdsByCards, listTags } from '../repository/tags.ts'
import { listPlanConditionsOfPlans } from '../repository/plan-condition-events.ts'
import { contextAnswersOfCards } from '../repository/trade-context.ts'
import type { CalendarSource } from '../live/calendar-source.ts'
import { readDayReviewInput } from './day-review-input.ts'
import { liveEventsOf } from './live-events.ts'
import { newsDayOf } from '../live/news-day.ts'
import { prepCardsOf } from '../prep/attachment.ts'
import { getDayRoutine } from '../repository/day-routines.ts'
import { listNamedAfterClose } from '../repository/setup-history.ts'
import { dayWatchOf } from './day-attachments.ts'

export interface ExportDeps {
  readonly db: Db
  readonly mediaRoot: string
  /** Where packages are written. **Null: nothing is exported at all** — what every test that names no folder gets. */
  readonly exportRoot: string | null
  readonly newId: () => string
  /** His local day now (`localDay()`): day.md's `## Watch` says nothing yet of a day not over with no read (WATCH-1, D-956). */
  readonly today: () => string
  /** The recorder's calendar, for the day's news line (WRAP-2); none wired, every day's news is unknown. */
  readonly calendar?: CalendarSource | undefined
  /** His journal or the simulator's — `trades.csv`'s `mode` (SIM-D3). WORK when absent. */
  readonly mode?: JournalInstance | undefined
  /**
   * The simulator's slippage for a day, for `trades.csv`'s `slippage_points` (SIM-F6, D-749): known only for the day it
   * is playing — null for any other, whose fills may have run at another setting. Absent in his journal — the cell empty.
   */
  readonly slippagePoints?: ((day: string) => number | null) | undefined
}

/**
 * **One day, read and written as its AI package** (owner's item 9, D-542). Null when the day holds no card: there is
 * nothing to hand an AI, and an empty folder would say otherwise.
 *
 * - The computed block is the review's **frozen snapshot**, never recomputed; a day with no saved review is exported
 *   with "not reviewed" in its place (his answer, 2026-10-13: every day with cards).
 * - `trades.csv` is one row per position, each figure the one the card shows (`dayFacts`' own rows) — so an unreviewed
 *   day still has its trades, and nothing about it is stored.
 * - Images are copied under the name of their own file; the journal's media folder is only read.
 */
export function exportDay({ db, mediaRoot, exportRoot, newId, calendar, mode, slippagePoints, today }: ExportDeps & { exportRoot: string }, account: Account, day: string): string | null {
  const read = readDayExport({ db, calendar, today }, account, day)
  if (read === null) return null
  return writeDayPackage(exportRoot, mediaRoot, {
    alias: folderOf(account, listAccounts(db)),
    day,
    markdown: dayMarkdown(read.markdown),
    csv: tradesCsv(read.trades, account.currency, read.markdown.setups, mode, slippagePoints?.(day) ?? null),
    images: read.images,
  }, newId())
}

/** What one day's package is written from — `day.md`'s input, its images, `trades.csv`'s rows. */
export interface DayExportRead {
  readonly markdown: DayExport
  readonly images: readonly PackageImage[]
  readonly trades: readonly CsvTrade[]
  /** The day's facts as they compute now — the evening draft's input beside `day.md` (AI-1C, D-827). */
  readonly facts: DayFacts
}

/**
 * **One day, read as the exporter reads it** — and as «گفت‌وگو»'s context pack reads today (AI-1A, D-800): one read, so
 * the pack can never say of a day what the export would not. Null when the day holds no card.
 */
export function readDayExport({ db, calendar, today }: Pick<ExportDeps, 'db' | 'calendar' | 'today'>, account: Account, day: string): DayExportRead | null {
  const input = readDayReviewInput(db, account.id, day, newsDayOf(db, calendar, account, day))
  if (input.cards.length === 0) return null

  const facts = dayFacts(input)
  const review = getDayReview(db, account.id, day)
  const snapshot = review === null ? null : (listSnapshots(db, review.id).at(-1) ?? null)
  const priceScaleOf = (symbol: string | null): number | null => definitionFor(input.instruments, symbol)?.price_scale ?? null

  const stored = listImagesByCards(db, input.cards.map((card) => card.id))
  // His tags as they read now (FIELD-1D, D-597) — like the cards, never a frozen fact; a view's filter never reaches here.
  const labels = new Map(listTags(db, account.id).map((tag) => [tag.id, tagLabel(tag)]))
  const byCard = listTagIdsByCards(db, input.cards.map((card) => card.id))
  const tags = Object.fromEntries(Object.entries(byCard).map(([cardId, ids]) => [cardId, ids.flatMap((id) => labels.get(id) ?? [])]))
  const images: PackageImage[] = []
  const named: Record<string, string[]> = {}
  // A #live's screenshots are its trade's, from its event (LIVE-1) — copied once, even when its trade is filed on another day.
  const liveEvents = liveEventsOf(db, account.id, input.cards)
  for (const card of input.cards) {
    for (const image of [...(stored[card.id] ?? []), ...(liveEvents[card.id]?.images ?? [])]) {
      const file = path.posix.basename(image.file_path)
      if (!images.some((one) => one.mediaPath === image.file_path)) images.push({ mediaPath: image.file_path, file })
      ;(named[card.id] ??= []).push(file)
    }
  }

  // Each card's history (FIELD-1E, D-607): its lines in day.md, and its count of edits in trades.csv.
  const revisions = Object.fromEntries(input.cards.map((card) => [card.id, listRevisions(db, card.id)]))
  const edits = (cardId: string): number => (revisions[cardId] ?? []).filter((revision) => revision.seq > 0).length

  // Each trade's entry stamps (GREEN-1, D-659), as its card shows them now: its line in day.md (trades.csv's cells: `dayTradeRows`).
  const stamps = Object.fromEntries(tradeStamps(input.stamps))
  // SETUP-BULK-1 (D-1187): whose play was named after the close — beside the facts, never in them: a saved review does not read as changed.
  const namedAfterClose = listNamedAfterClose(db, account.id)
  // Which half of a two-target plan each trade is, from its own order (PLAN-PARTS-2, D-1243).
  const partOf = partsOfPositions(db, account.id)
  const orderPart = (card: { readonly mt5_position_ticket: string | null }) => (card.mt5_position_ticket === null ? null : (partOf.get(card.mt5_position_ticket) ?? null))
  // The day's trades as the facts give them (`dayTradeRows`, SCAN-1 D-1191), each with his tags and his edits beside it.
  const trades: CsvTrade[] = dayTradeRows(input, facts, namedAfterClose).map((row) => ({ ...row, tags: tags[row.card.id] ?? [], revisions: edits(row.card.id), orderPart: orderPart(row.card) }))

  return {
    markdown: {
      day, accountName: nameWithoutLogin(account.name, account.mt5_account_number), maskedLogin: maskLogin(account.mt5_account_number), currency: account.currency,
      cards: input.cards, plans: input.linkedPlans, images: named, priceScaleOf, setups: input.setups, namedAfterClose, contexts: input.contexts, moods: input.moods, news: facts.news,
      moves: Object.fromEntries(facts.trades.rows.map((row) => [row.card_id, row.moves])), tags, revisions, liveEvents, stamps, localTime: localDateTime,
      dayEnd: input.dayEnd, missedIds: new Set(facts.plans.rows.filter((row) => row.state === 'missed').map((row) => row.card_id)), review, snapshot, changedAfterReview: snapshot !== null && factsDiffer(snapshot.facts, facts),
      orderParts: Object.fromEntries(input.cards.flatMap((card) => { const part = orderPart(card); return part === null ? [] : [[card.id, part]] })),
      thread: threadOf(db, account.id, day),
      conditions: listPlanConditionsOfPlans(db, input.cards.map((card) => card.id)), // SIG-A engine (D-860)
      // SMB7-B (D-935): each trade's five context answers, as written once — a trade never asked has no key, and no line.
      contextAnswers: Object.fromEntries(contextAnswersOfCards(db, input.cards.map((card) => card.id)).map((row) => [row.card_id, answersOf(row)])),
      // PREP-1's cross-check, from the prep cards the day holds (one per symbol), and the day's routine row (SMB7-C, 0062).
      prep: Object.values(prepCardsOf(db, account.id, input.cards)).sort((a, b) => (a.symbol < b.symbol ? -1 : 1)),
      routine: getDayRoutine(db, account.id, day),
      watch: dayWatchOf(db, account.id, day, today()), // WATCH-1: was the journal watching this day — day.md's `## Watch`
    },
    images,
    trades,
    facts,
  }
}

/** The day's «گفت‌وگو», in order — none when he never asked (AI-1C, D-828). */
function threadOf(db: Db, accountId: string, day: string): DayExport['thread'] {
  const thread = getAiThread(db, accountId, day)
  return thread === null ? [] : listAiMessages(db, thread.id)
}

/**
 * **A day or a range, exported** — each day with cards written, each without one named as skipped. A failure is
 * answered, never thrown: an export is a copy made for a reader, and it must not fail the save it follows.
 */
export function exportDays(deps: ExportDeps, account: Account, from: string, to: string): ExportAnswer {
  const { exportRoot } = deps
  if (exportRoot === null) return { ok: false, error: 'no export folder is configured for this journal' }
  const days = daysBetween(from, to)
  if (days === null) return { ok: false, error: 'the range runs from an earlier day to a later one, and covers at most a year' }

  const written: string[] = []
  const skipped: string[] = []
  for (const day of days) {
    try {
      const folder = exportDay({ ...deps, exportRoot }, account, day)
      if (folder === null) skipped.push(day)
      else written.push(folder)
    } catch (cause: unknown) {
      // The system's own message names full paths — the media folder's among them — so only its code is passed on.
      const code: unknown = (cause as { code?: unknown }).code
      const why = typeof code === 'string' ? code : 'not written'
      return { ok: false, error: `${day} could not be exported (${why}); ${String(written.length)} day(s) before it were written` }
    }
  }
  return { ok: true, written, skipped }
}

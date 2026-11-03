import { moodGate } from '../../shared/day-mood/gate.ts'
import { positionOf } from '../../shared/live-guard/position-of.ts'
import type { GuardStatus } from '../../shared/live-guard/status.ts'
import type { TipReason } from '../../shared/lessons/triggers.ts'
import type { Account } from '../../shared/schemas/account.ts'
import type { Card } from '../../shared/schemas/card.ts'
import type { Lesson, LessonImpression } from '../../shared/schemas/lesson.ts'
import type { TipSettings } from '../../shared/schemas/tip-settings.ts'
import { tipEventsOf, type TipEvents } from '../../shared/tips/events.ts'
import type { ShownTip } from '../../shared/tips/wire.ts'
import { getCardKind } from '../../shared/card-kinds/index.ts'
import { isOpenTrade } from '../../shared/trade-open.ts'
import { nowIsoWithOffset } from '../../shared/time.ts'
import type { Db } from '../db/connection.ts'
import { FIRST_OPEN, firedToday, momentsToAsk, type TodayFacts } from '../domain/tips/fired.ts'
import { selectTip, type Position } from '../domain/tips/select-tip.ts'
import { listCardsByDay } from '../repository/cards.ts'
import { listDayMoods } from '../repository/day-moods.ts'
import { getGuardSettings } from '../repository/guard-settings.ts'
import { insertImpression, listAllImpressions, listImpressionsOfDay } from '../repository/lesson-impressions.ts'
import { listLessons } from '../repository/lessons.ts'
import type { TipMemory } from './memory.ts'

/**
 * **A look of the day's page: the moments that hold, each shown a tip or not, and the day's tips** (MENTOR-1B). The
 * page asks on open, after every write and on every change the guard reports; the first look of a broker day is
 * PRE_SESSION's moment and the rotation's start (R4). Each tip shown is one impression row, written in one transaction
 * with the reads that chose it.
 */
export interface TipDeps {
  readonly db: Db
  readonly now: () => Date
  readonly newId: () => string
  readonly status: () => GuardStatus
  readonly memory: TipMemory
  readonly settings: () => TipSettings
}

/**
 * **Whether a position is open, for a tip** — the guard's answer (`positionOf`), and while it cannot tell, the journal's:
 * a #trade of the day MetaTrader filled and nothing has settled (`isOpenTrade`). Neither knowing reads as UNKNOWN, which
 * a tip treats as not open — a tip is a voice, not a gate (scope-warden's cut 6: here, not in the shared `positionOf`).
 */
export function tipPosition(status: GuardStatus, accountId: string, dayCards: readonly Card[]): Position {
  const guard = positionOf(status, accountId)
  if (guard !== 'UNKNOWN') return guard
  const settling = (trade: Card): Card[] => dayCards.filter((card) => card.settles_card_id === trade.id && card.deleted_at === null)
  const trades = dayCards.filter((card) => card.deleted_at === null && getCardKind(card.kind).linkedFrom !== null)
  return trades.some((trade) => isOpenTrade(trade, settling(trade))) ? 'OPEN' : 'UNKNOWN'
}

/** The guard's budget and trade count for this account, only when it watches it and knows them. */
function guardFacts(status: GuardStatus, accountId: string): Pick<TodayFacts, 'budget' | 'trades'> {
  if (status.state !== 'watching' || status.account_id !== accountId) return { budget: null, trades: null }
  const budget = status.budget
  const known = budget !== null && budget.budget_minor !== null && budget.used.state === 'known'
  return {
    budget: known ? { used_minor: budget.used.used_minor, budget_minor: budget.budget_minor } : null,
    trades: status.trades,
  }
}

type Shown = { readonly impression: LessonImpression; readonly lesson: Lesson }

/** What the reasons would show, one at a time, each choice seeing the ones before it — pure over what it is handed. */
function chooseTips(deps: TipDeps, account: Account, day: string, reasons: readonly TipReason[], position: Position, read: { lessons: readonly Lesson[]; impressions: readonly LessonImpression[] }, newId: () => string): Shown[] {
  const now = deps.now()
  const settings = deps.settings()
  const seen = [...read.impressions]
  const shown: Shown[] = []
  for (const reason of reasons) {
    const choice = selectTip({ accountId: account.id, brokerDay: day, reason, position, settings }, read.lessons, seen, now)
    if (choice === null) continue
    const impression: LessonImpression = {
      id: newId(), lesson_id: choice.lesson.id, account_id: account.id, broker_day: day, slot: choice.slot, trigger_code: reason,
      shown_at: nowIsoWithOffset(now), response: null, responded_at: null,
    }
    seen.push(impression)
    shown.push({ impression, lesson: choice.lesson })
  }
  return shown
}

/** Shows what the reasons ask for — chosen and written in one transaction with the reads that chose them. */
export function showTips(deps: TipDeps, account: Account, day: string, reasons: readonly TipReason[], position: Position): Shown[] {
  if (reasons.length === 0) return []
  return deps.db.transaction(() => {
    const shown = chooseTips(deps, account, day, reasons, position, { lessons: listLessons(deps.db), impressions: listAllImpressions(deps.db) }, deps.newId)
    for (const { impression } of shown) insertImpression(deps.db, impression)
    return shown
  })()
}

/**
 * The day's moments that would be asked now, and the position they are judged in; dropped ones remembered (memory
 * only). PRE_SESSION holds until a look has asked it this broker day (`asked`), so the read that finds it due does not
 * spend it.
 */
function dueToday(deps: TipDeps, account: Account, day: string): { readonly ask: TipReason[]; readonly position: Position } {
  const cards = listCardsByDay(deps.db, account.id, day)
  const position = tipPosition(deps.status(), account.id, cards)
  const facts: TodayFacts = {
    events: tipEventsOf(cards),
    moodGateOpen: moodGate(listDayMoods(deps.db, account.id, day), getGuardSettings(deps.db, account.id).end_moods) !== null,
    ...guardFacts(deps.status(), account.id),
    firstLook: !deps.memory.asked(account.id, day, FIRST_OPEN),
  }
  const shownToday = new Set<string>(listImpressionsOfDay(deps.db, account.id, day).map((row) => row.trigger_code))
  const moments = momentsToAsk(firedToday(facts), position, { dropped: deps.memory.dropped(account.id, day), shownToday })
  deps.memory.drop(account.id, day, moments.drop)
  return { ask: moments.ask, position }
}

/**
 * **A read of the day: would a look show a tip now?** — the page's GET: a dry run of the same choice, writing nothing in
 * the journal. Its memory-only part: the day's first look (the rotation's start, R4). So a page that shows no tip sends
 * nothing but GETs (`live-trade.spec`, `terminal.spec`).
 */
export function tipPending(deps: TipDeps, account: Account, day: string): boolean {
  deps.memory.look(account.id, day, deps.now().getTime())
  const { ask, position } = dueToday(deps, account, day)
  if (ask.length === 0) return false
  return chooseTips(deps, account, day, ask, position, { lessons: listLessons(deps.db), impressions: listAllImpressions(deps.db) }, () => 'dry-run').length > 0
}

/** **A look: the day's moments asked, and each tip they choose written** — the page's POST, sent only when one is due. */
export function lookToday(deps: TipDeps, account: Account, day: string): void {
  deps.memory.look(account.id, day, deps.now().getTime())
  const { ask, position } = dueToday(deps, account, day)
  showTips(deps, account, day, ask, position)
  deps.memory.markAsked(account.id, day, ask)
}

/** The day's shown tips as the page draws them, each moment of a card placed under it. */
export function shownTipsOf(db: Db, accountId: string, day: string, events: TipEvents = tipEventsOf(listCardsByDay(db, accountId, day))): ShownTip[] {
  const lessons = new Map(listLessons(db).map((lesson) => [lesson.id, lesson]))
  const cardOf: Partial<Record<TipReason, string | null>> = events
  return listImpressionsOfDay(db, accountId, day).flatMap((row) => {
    const lesson = lessons.get(row.lesson_id)
    if (lesson === undefined) return []
    return [{
      impression_id: row.id, lesson_id: lesson.id, text_fa: lesson.text_fa, mentor: lesson.mentor, source_kind: lesson.source_kind,
      polarity: lesson.polarity, reason: row.trigger_code, slot: row.slot, shown_at: row.shown_at, response: row.response,
      card_id: row.slot === 'RESULT_MOOD' ? (cardOf[row.trigger_code] ?? null) : null,
    }]
  })
}

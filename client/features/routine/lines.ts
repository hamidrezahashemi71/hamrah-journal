import type { ReactNode } from 'react'

import { holdsScenario } from '../../../shared/card-kinds/link.ts'
import { formatMinor } from '../../../shared/money.ts'
import { newsOf, type NewsDay } from '../../../shared/news/news-days.ts'
import type { Challenge } from '../../../shared/routine/challenge.ts'
import type { PrepAccountFacts } from '../../../shared/prep/account.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import type { DayRoutineRow } from '../../../shared/schemas/day-routine.ts'
import { SP2L_RULES } from '../../../shared/sp2l/params.ts'
import type { Words } from '../../app/locale/words.ts'
import { newsLines } from '../news-day/newsDay.ts'
import type en from './locale/en.ts'

/**
 * **What «آیین پیش‌بازار» says, as text** (SMB7-C) — pure, so every line is a test; the views only place them. Figures
 * Latin (P1); a figure the journal does not know is «—», never 0.
 */
type RoutineWords = Words<typeof en>

const pad = (value: number): string => String(value).padStart(2, '0')

/** A figure the journal does not know — the same mark in both languages, so it is no locale word. */
const UNKNOWN_FIGURE = '—'

/** S4: «تا 10:30 بروکر» — the detector's first signal candle, one number (`SP2L_RULES.windowFromMinute`), never a copy. */
export const deadlineText = (words: RoutineWords): string =>
  words.deadline(`${pad(Math.floor(SP2L_RULES.windowFromMinute / 60))}:${pad(SP2L_RULES.windowFromMinute % 60)}`)

/** «10:14» — his clock, from the instant the server stamped with his offset. */
export const clockOf = (instant: string): string => instant.slice(11, 16)

/** The finished routine's one line, and what it passed by. */
export function doneText(row: DayRoutineRow, words: RoutineWords): string {
  const skipped = row.skipped_steps ?? []
  return `${words.done(clockOf(row.finished_at ?? ''))}${skipped.length === 0 ? '' : words.doneSkipped(skipped.map((step) => words.skippedStep[step]).join(words.separator))}`
}

/** MARKET_PREP step 0's account line: SURVIVE-1's facts as the guard last measured them (`prepAccountOf`). */
export function accountLineOf(facts: PrepAccountFacts | null, currency: string, words: RoutineWords): ReactNode {
  if (facts === null) return words.accountUnknown
  const money = (minor: number | null): string => (minor === null ? UNKNOWN_FIGURE : `${formatMinor(minor)} ${currency}`)
  const halved = facts.budget_minor !== null && facts.budget_halved ? words.halved : null
  const half = facts.half_risk === null ? UNKNOWN_FIGURE : facts.half_risk ? words.yes : words.no
  return words.account(money(facts.budget_minor), halved, money(facts.daily_room_minor), money(facts.total_room_minor), half)
}

/** Today's high-impact releases, broker clock first (MARKET_PREP's ±15 windows are on it); unknown said as such. */
export function newsTextOf(news: NewsDay | undefined, words: RoutineWords): readonly string[] {
  if (news === undefined || news.state === 'unknown') return [words.newsUnknown]
  if (newsOf(news).length === 0) return [words.newsNone]
  return [words.newsHeading, ...newsLines(news).map((line) => words.newsLine(line.broker, line.local, line.name, line.currency))]
}

/** The day's live #plan cards — asked of the registry (the kind that holds a scenario), never by naming it; «2 تا 3» is
 * MARKET_PREP's count, said, never enforced. */
export const planCount = (cards: readonly Pick<Card, 'kind' | 'deleted_at'>[]): number =>
  cards.filter((card) => holdsScenario(card.kind) && card.deleted_at === null).length

/**
 * **The challenge's one quiet line atop «آمار»** (S7, R2, R4): which day of the 30, the days kept, and each broken day
 * by its date — plainly, no colour and no alert. Off says nothing; no setup list says that nothing is counted.
 */
export function challengeLine(challenge: Challenge, words: RoutineWords): string | null {
  if (challenge.state === 'OFF') return null
  if (challenge.state === 'NO_LIST') return words.stats.noList
  const head = challenge.over ? words.stats.over(challenge.adherent) : words.stats.challenge(challenge.day_n, challenge.adherent)
  return challenge.broken.length === 0 ? head : `${head}${words.stats.broken(challenge.broken.map((day) => day.slice(5)).join(words.separator))}`
}

import { formatMinor } from '../../../shared/money.ts'
import type { PrepAccountFacts } from '../../../shared/prep/account.ts'
import { PREP_CARD_FA as FA } from '../../../shared/prep/card-words.ts'
import { brokerClockOf, type NewsWindow } from '../../../shared/prep/news-windows.ts'
import { formatScaled } from '../../../shared/price.ts'
import type { PrepLevelKind, PrepLevelRow, PrepRunRow } from '../../../shared/schemas/prep.ts'
import { moveText, ratioText } from '../../../shared/sp2l/context-text.ts'

/**
 * **The text of the card «پرپ خودکار 09:30»** (PREP-1 item 3) — written once, from the indicator's file as imported, the
 * day's calendar and the guard's last figures. Pure. Fixed layout, top to bottom: the title, the indicator's reading
 * of the window, the levels as a ladder (highest first, as on the chart), the news windows, the account line.
 *
 * The indicator's own reading only: SIG-A's row of record and the cross-check sit under the card, derived on every day
 * read (D-940) — SIG-A's row may land a minute after the file. MM and RN say what they are for, never an entry. A level's
 * name is the chart's (`PDH`, `OR-H`, `RN`), so the card and the chart read the same.
 */
export interface PrepCardInput {
  readonly run: Pick<PrepRunRow, 'symbol' | 'broker_day' | 'label' | 'ratio_bp' | 'move_atr_hundredths' | 'atr5_scaled' | 'atr1_scaled' | 'm5_bars'>
  readonly levels: readonly Pick<PrepLevelRow, 'kind' | 'price_scaled' | 'touches_48h'>[]
  readonly priceScale: number
  /** Null: the calendar does not cover the day. */
  readonly news: readonly NewsWindow[] | null
  /** Null: the guard is not watching this account. */
  readonly account: PrepAccountFacts | null
  readonly currency: string
}

/** The chart's name for each kind: the two round numbers are both `RN`. */
const CHART_NAME: Readonly<Record<PrepLevelKind, string>> = { PDH: 'PDH', PDL: 'PDL', 'OR-H': 'OR-H', 'OR-L': 'OR-L', MM: 'MM', 'RN-ABOVE': 'RN', 'RN-BELOW': 'RN' }
export const chartNameOf = (level: PrepLevelKind): string => CHART_NAME[level]

/** What a level that is never an entry is for: MM a structural target, RN a magnet. */
const ROLE: Readonly<Partial<Record<PrepLevelKind, string>>> = { MM: FA.role.MM, 'RN-ABOVE': FA.role.RN, 'RN-BELOW': FA.role.RN }

function levelLine(level: PrepCardInput['levels'][number], priceScale: number): string {
  const price = formatScaled(level.price_scaled, priceScale)
  const name = chartNameOf(level.kind)
  if (level.touches_48h !== null) return `${name} ${price} ×${String(level.touches_48h)}`
  return `${name} ${price} — ${ROLE[level.kind] ?? ''}`
}

function newsLines(news: readonly NewsWindow[] | null): string[] {
  if (news === null) return [FA.newsUnknown]
  if (news.length === 0) return [FA.newsNone]
  return [FA.news, ...news.map((window) => `${brokerClockOf(window.from_broker_unix)}–${brokerClockOf(window.to_broker_unix)} ${window.names.join('، ')}`)]
}

function accountLine(account: PrepAccountFacts | null, currency: string): string {
  if (account === null) return FA.accountUnknown
  const money = (minor: number | null): string => (minor === null ? FA.none : formatMinor(minor))
  const budget = account.budget_minor === null ? FA.none : `${formatMinor(account.budget_minor)} ${currency}${account.budget_halved ? ` ${FA.halved}` : ''}`
  const half = account.half_risk === null ? FA.none : account.half_risk ? FA.yes : FA.no
  return FA.account(budget, money(account.daily_room_minor), money(account.total_room_minor), half)
}

export function prepCardBody(input: PrepCardInput): string {
  const { run, priceScale } = input
  const ladder = [...input.levels].sort((a, b) => b.price_scaled - a.price_scaled)
  return [
    FA.title(run.symbol, run.broker_day),
    FA.context(FA.labels[run.label], ratioText(run.ratio_bp), moveText(run.move_atr_hundredths), formatScaled(run.atr5_scaled, priceScale), formatScaled(run.atr1_scaled, priceScale), run.m5_bars),
    '',
    FA.levels,
    ...ladder.map((level) => levelLine(level, priceScale)),
    '',
    ...newsLines(input.news),
    accountLine(input.account, input.currency),
  ].join('\n')
}

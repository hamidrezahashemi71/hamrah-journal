/**
 * **An order that turned up after it was recorded as not placed — said on the desktop** (EXEC-SENT-1, D-1104;
 * `FARSI_COPY_REVIEW.md` §152 strings 8 and 8b, APPROVED). One sentence naming the order and its plan, and a second when
 * the plan holds another live order: two orders of one plan may be in MetaTrader, and only he can remove one (the EA
 * accepts no reason for that — the plan's §2.9). Pure: the caller hands the language's table. No money, no P&L.
 */
export interface TurnUpWords {
  /** `plan` is null when the plan was destroyed for good (M6): the order alone is named. */
  readonly turnedUp: (order: string, plan: string | null) => string
  readonly two: string
  /** The window's quiet line: the moment the journal read it, on the broker's clock. */
  readonly brokerTime: (time: string) => string
}

export const TURN_UP_WORDS: { readonly en: TurnUpWords; readonly fa: TurnUpWords } = {
  en: {
    turnedUp: (order: string, plan: string | null) => `Order ${order}${plan === null ? '' : ` of plan ${plan}`} is in MetaTrader, though it was recorded as not placed.`,
    two: 'Two orders of this plan are in MetaTrader now — remove one there.',
    brokerTime: (time: string) => `${time} broker time`,
  },
  fa: {
    turnedUp: (order: string, plan: string | null) => `سفارش ${order}${plan === null ? '' : ` از پلن ${plan}`} در متاتریدر هست، با اینکه «گذاشته نشد» ثبت شده بود.`,
    two: 'اکنون دو سفارش این پلن در متاتریدر است — یکی را همان‌جا بردارید.',
    brokerTime: (time: string) => `${time} بروکر`,
  },
}

export interface TurnUpFacts {
  /** `ORDER:<n>` — said by its digits, as MetaTrader lists it. */
  readonly ticket: string
  readonly plan: string | null
  readonly anotherLive: boolean
  /** The broker's wall clock when the journal judged it, `YYYY-MM-DDTHH:MM:SS`. */
  readonly atBroker: string
}

export function turnUpNoticeOf(facts: TurnUpFacts, words: TurnUpWords): { readonly lines: readonly string[]; readonly quiet: string } {
  const said = words.turnedUp(facts.ticket.replace(/^ORDER:/u, ''), facts.plan)
  return { lines: facts.anotherLive ? [said, words.two] : [said], quiet: words.brokerTime(facts.atBroker.slice(11, 16)) }
}

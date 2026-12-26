import type { ReactNode } from 'react'

import { explainPrice, explainScaled, HUNDREDTHS_SCALE } from '../format.ts'
import { BLANK_RISK_REFUSAL } from '../positionRules.ts'

/**
 * The position boxes, the read-out, and the account's rules said beside them — `FARSI_COPY_REVIEW.md` §4.
 * Byte-identical to what the components said before 12b-2: `e2e/warnings.spec.ts` reads these sentences
 * whole, and `e2e/screen-vs-row.ts` finds figures by these labels.
 *
 * A sentence with a figure takes the figure already formatted, in Latin digits (spec §2).
 */
/** §27's one approved sentence, said in two places: under inert boxes, and as the save's refusal (D-305). */
const PICK_SYMBOL_FIRST = 'Pick a symbol first — the price format depends on it.'

const en = {
  position: {
    legend: 'Position',
    entry: 'Entry',
    stop: 'Stop',
    target: 'Target',
    /** D-305, `FARSI_COPY_REVIEW.md` §27 — under the price row while two instruments wait for a pick. */
    pickSymbolFirst: PICK_SYMBOL_FIRST,
  },
  fields: {
    symbol: 'Symbol',
    direction: 'Direction',
    long: 'Long',
    short: 'Short',
    riskPct: 'Risk %',
    riskAmount: 'Risk amount',
    volume: 'Volume',
    volumeLots: 'Volume (lots)',
    notes: 'Notes',
    /** INSTR-1, §52: a new account defines nothing until a symbol is read from its own terminal — and says where. */
    noInstruments:
      'This account defines no symbol yet, so a position cannot be priced. Define one on the MetaTrader page. The rest of the card still saves.',
    noBalance:
      'The account balance has not loaded, so a risk percentage and a size cannot be worked out yet. Everything else on this card still saves.',
    blankRisk: BLANK_RISK_REFUSAL,
    /** Under the risk % while it is the symbol's frame (RISK-FRAME-1, FARSI §177 row 7, approved 2026-12-17 03:40). */
    symbolDefault: 'Symbol default',
  },
  groups: {
    plan: 'Risk and size',
    trade: 'Size and risk',
  },
  hints: {
    ofBalance: 'Of the balance',
    inMoney: 'Or say it in money',
    computed: 'Computed',
    sent: 'What was sent',
  },
  readout: {
    risk: 'Risk',
    rr: 'R:R',
    size: 'Size',
    breakEven: 'Break-even',
    beforeCosts: 'win rate, before costs',
    lots: (lots: string): ReactNode => `${lots} lot`,
    noStop: 'The stop is at the entry, so there is no risk to size against.',
    belowMinLot: 'Even the smallest lot risks more than that, so this trade cannot be taken at this risk.',
  },
  /**
   * A saved plan's copy icons (14b, D-207). Each name carries the figure's own visible label, so the button is found
   * by what is printed beside it.
   */
  copy: {
    volume: 'Copy size',
    entry: 'Copy entry',
    stop: 'Copy stop',
    target: 'Copy target',
    done: 'Copied',
    failed: 'Not copied — the clipboard still holds what was there before.',
  },
  advice: {
    rrUnder: (limit: string, target: string | null): ReactNode =>
      `Under your ${limit} minimum.${target === null ? '' : ` Target ${target} reaches it.`}`,
    riskOver: (limit: string, lots: string | null): ReactNode =>
      `Over your ${limit} limit.${lots === null ? ' No lot size keeps within it at this stop.' : ` ${lots} lot keeps within it.`}`,
  },
  mark: {
    rrUnder: (limit: string): ReactNode => `under ${limit} min`,
    riskOver: (limit: string): ReactNode => `over ${limit} max`,
  },
  /**
   * Inside the rule (14f, D-220). The figure against its limit, so the words say what the colour says. On a plan,
   * a sentence; on a trade, a tag in the marks' own register. None of these may say "Under your", "Over your",
   * "minimum" or "limit": `e2e/warnings.spec.ts` reads those as the warnings.
   */
  within: {
    risk: (actual: string, limit: string): ReactNode => `${actual} of your ${limit} ceiling.`,
    rrAt: (actual: string, limit: string): ReactNode => `${actual}, at your ${limit} floor.`,
    rrAbove: (actual: string, limit: string): ReactNode => `${actual}, above your ${limit} floor.`,
  },
  withinMark: {
    risk: (limit: string): ReactNode => `within ${limit} max`,
    rr: (limit: string): ReactNode => `at or above ${limit} min`,
  },
  /** Nothing was checked, and why — plain words, no tone, so they cannot pass for a pass (14f, D-220). */
  unchecked: {
    noCeiling: 'No risk ceiling set on this account.',
    noFloor: 'No R:R floor set on this account.',
    noTarget: 'No target, so no R:R to check.',
  },
  /** SIZE-CEIL-1 (§187): the ceiling of a new plan, under its lots — the most it may risk, why no plan, or why not known. */
  ceiling: {
    sized: (money: string, pct: string, limit: string): ReactNode => `Ceiling: ${money} (${pct}) — ${limit}`,
    limit: { FRAME: 'the symbol’s frame', SYMBOL_DAY: 'the symbol’s room today', ACCOUNT_DAY: 'the account’s room today', OPEN_RISK: 'the open-risk room' },
    above: 'above the ceiling',
    belowMin: (money: string, pct: string, limit: string): ReactNode => `No new plan — the ceiling, ${money} (${pct}), is below your least per plan: ${limit}`,
    belowMinBare: 'No new plan — the ceiling is below your least per plan',
    dayStop: (losses: string): ReactNode => `No new plan — the day’s stop (${losses} losing trades)`,
    weekKill: (symbol: string, r: string): ReactNode => `No new plan — the weekly limit of ${symbol} (${r})`,
    unknown: (why: string): ReactNode => `Ceiling not known — ${why}`,
    why: {
      NO_READ: 'today’s trades were not read from MetaTrader',
      NO_FRAME: 'this symbol has no risk per trade of its own',
      CLOSE_WITHOUT_CARD: 'a close of today has no card yet',
      OPEN_RISK_UNKNOWN: 'an open position has no stop, or cannot be priced',
      NOT_TODAY: 'it is read on today’s page only',
      NOT_READ: 'the risk guard has not answered yet',
      NOT_WATCHING: 'the risk guard is not watching this account now',
      ABSENT: 'the risk guard gave none for this symbol',
    },
  },
  /** PLAN-2 item 1 (§88): «قیمت لحظه‌ای» beside the entry — his press reads MetaTrader's quote once and fills the box. */
  liveEntry: {
    button: 'Live price',
    age: (seconds: number): string => `${String(seconds)} s ago`,
    noSymbol: 'Pick the symbol first',
    noSide: 'Pick the side first',
    absent: {
      connector: 'MetaTrader is not connected',
      route: 'MetaTrader is not connected',
      terminal: 'The MetaTrader terminal does not answer',
      unreadable: 'MetaTrader’s answer could not be read',
      'other-account': 'MetaTrader is on another account',
      'undefined-symbol': 'This account has not defined this symbol',
      scale: 'This symbol’s decimals differ from MetaTrader’s',
      'no-price': 'MetaTrader has no price for this symbol',
      'no-clock': 'The broker’s clock has not been measured for this account yet: sync a day from MetaTrader first.',
      stale: 'MetaTrader’s price is more than 10 seconds old',
    },
  },
  /**
   * Why a box that will not read refuses the save, or `null` when it reads (or is empty). The English is the
   * parser's own sentence, through the functions `format.test.ts` pins — nothing written a second time.
   */
  refuse: {
    price: (text: string, priceScale: number): string | null => explainPrice(text, priceScale),
    volume: (text: string): string | null => explainScaled(text, HUNDREDTHS_SCALE, 'volume'),
    percentage: (text: string): string | null => explainScaled(text, HUNDREDTHS_SCALE, 'percentage'),
    /** A restored draft's prices still waiting for their symbol's scale — refused, never dropped (D-305). */
    awaitingScale: PICK_SYMBOL_FIRST,
  },
}

export default en

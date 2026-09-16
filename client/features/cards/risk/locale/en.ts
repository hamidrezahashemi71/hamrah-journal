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
const en = {
  position: {
    legend: 'Position',
    entry: 'Entry',
    stop: 'Stop',
    target: 'Target',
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
    noInstruments: 'No instruments are set up, so a position cannot be priced. The rest of the card still saves.',
    noBalance:
      'The account balance has not loaded, so a risk percentage and a size cannot be worked out yet. Everything else on this card still saves.',
    blankRisk: BLANK_RISK_REFUSAL,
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
   * Why a box that will not read refuses the save, or `null` when it reads (or is empty). The English is the
   * parser's own sentence, through the functions `format.test.ts` pins — nothing written a second time.
   */
  refuse: {
    price: (text: string, priceScale: number): string | null => explainPrice(text, priceScale),
    volume: (text: string): string | null => explainScaled(text, HUNDREDTHS_SCALE, 'volume'),
    percentage: (text: string): string | null => explainScaled(text, HUNDREDTHS_SCALE, 'percentage'),
  },
}

export default en

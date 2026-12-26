import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { CARD_KIND_IDS } from '../../../../shared/card-kinds/types.ts'
import { composeBody } from '../../../../shared/ai/scenario.ts'
import type { Card } from '../../../../shared/schemas/card.ts'
import type { Instrument } from '../../../../shared/schemas/instrument.ts'
import type { Language } from '../../../app/language.ts'
import { LanguageContext } from '../../../app/locale/useWords.ts'
import { getCardKindUi } from '../kinds/index.ts'
import { planPricesOf } from '../kinds/plan/prices/planPrices.ts'
import { PlanPrices } from '../kinds/plan/prices/PlanPrices.tsx'
import { firstLineOf } from './CardSummary.tsx'

/**
 * **Every kind says what a folded card keeps** (14c §3). `CardKindUi.Summary` is required by type already; this
 * catches a registration that is not a component, which would fold a card into a blank row — in a new file, so
 * `registry.test.ts` stays as it was.
 */
describe('the line a folded card keeps', () => {
  it.each([...CARD_KIND_IDS])('%s registers one', (id) => {
    expect(typeof getCardKindUi(id).Summary, `${id}'s Summary is not a component`).toBe('function')
  })
})

/**
 * **The same answer where no card is drawn** (DAY-PIN-1, D-1118): every kind's one line, inline, nothing in it to press. Red-proofs,
 * this file alone: a trade's whole folded row; a plan of words alone with no line; a #result with none; the scenario block read
 * as an #analysis' words; a paragraph where a button holds the line.
 */
describe('the line that names a card at the day’s top', () => {
  const lineOf = (kind: Card['kind'], more: Partial<Card>): string => {
    const { Summary } = getCardKindUi(kind)
    const card = { id: '11111111-0000-4000-8000-000000000001', kind, symbol: null, direction: null, volume_lots_hundredths: null, body: '', setup_id: null, mistake_tags: null, ...more } as Card
    return renderToStaticMarkup(createElement(LanguageContext, { value: 'en' }, createElement(Summary, { card, layout: 'line' })))
  }
  const position = { symbol: 'XAUUSD', direction: 'SHORT', volume_lots_hundredths: 16 } as const

  it('is a position, as the folded row says it — a trade’s too, without the parts that are pressed', () => {
    const words = '<bdi dir="ltr">XAUUSD</bdi> Short · <bdi dir="ltr">0.16</bdi>'
    expect(lineOf('PLAN', { ...position, body: 'Sell the retest.' })).toBe(words)
    expect(lineOf('TRADE', { ...position, body: 'Sold.' })).toBe(words)
  })

  it('is the first line of his words for every kind whose row says nothing else', () => {
    const line = '<bdi dir="auto">Swept the high.</bdi>'
    for (const kind of CARD_KIND_IDS) expect([kind, lineOf(kind, { body: '\n Swept the high.\nThen back.' })]).toEqual([kind, line])
    expect(lineOf('NOTE', {})).toBe('')
  })

  it('is never an #analysis’ scenario block, which is the parser’s', () => {
    const scenario = { symbol: 'XAUUSD', direction: 'LONG', entry: '4100.00', stop: '4095.00', target: '4110.00', trigger: 'A close above 4100.', invalidation: 'A close under 4095.' } as const
    expect(lineOf('ANALYSIS', { body: composeBody('', scenario) })).toBe('')
    expect(lineOf('ANALYSIS', { body: composeBody('Over the high.', scenario) })).toBe('<bdi dir="auto">Over the high.</bdi>')
  })
})

describe('the first line of the prose', () => {
  it('is the first line, not the whole body', () => {
    expect(firstLineOf('London rejected 4400\nwaiting for NY')).toBe('London rejected 4400')
  })

  it('skips blank lines before it and trims it', () => {
    expect(firstLineOf('\n   \n  نقدینگی زیر کف  \nsecond')).toBe('نقدینگی زیر کف')
  })

  it('is nothing for a body with nothing in it', () => {
    expect(firstLineOf('')).toBeNull()
    expect(firstLineOf(' \n\t\n')).toBeNull()
  })

  it('keeps a long line whole — the ellipsis is the stylesheet’s, so no character is invented here', () => {
    const long = 'x'.repeat(500)
    expect(firstLineOf(long)).toBe(long)
  })
})

/**
 * **A folded plan's three prices** (UX-12 item 10, D-1109): entry, stop, target, in that order, at the symbol's decimals; a price
 * the plan lacks is left out and nothing stands for it (P1); no definition, no price. Red-proofs, this file alone: a missing
 * price drawn as «—» (the second case red); the target before the stop (the first); the scale defaulted to 100 (the fourth).
 */
describe('a folded plan’s prices', () => {
  const PLAN = { entry_price_scaled: 360_735, stop_price_scaled: 361_163, target_price_scaled: 359_880, target2_price_scaled: null }

  it('are entry, stop, target, in that order, at the symbol’s decimals', () => {
    expect(planPricesOf(PLAN, 100)).toEqual([{ of: 'entry', value: '3607.35' }, { of: 'stop', value: '3611.63' }, { of: 'target', value: '3598.80' }])
    expect(planPricesOf(PLAN, 1000).map((price) => price.value)).toEqual(['360.735', '361.163', '359.880'])
  })

  it('leave a missing one out — no dash, no empty pair', () => {
    expect(planPricesOf({ ...PLAN, stop_price_scaled: null }, 100).map((price) => price.of)).toEqual(['entry', 'target'])
    expect(planPricesOf({ entry_price_scaled: null, stop_price_scaled: null, target_price_scaled: null, target2_price_scaled: null }, 100)).toEqual([])
  })

  const markup = (card: Partial<Card>, language: Language, instruments: readonly Instrument[] = [{ symbol: 'XAUUSD', price_scale: 100 } as Instrument]): string =>
    renderToStaticMarkup(createElement(LanguageContext.Provider, { value: language }, createElement(PlanPrices, { card: { symbol: 'XAUUSD', ...PLAN, ...card } as Card, instruments })))

  it.each([['en', 'Entry 3607.35, Stop 3611.63, Target 3598.80'], ['fa', 'قیمت ورود 3607.35، حد ضرر 3611.63، حد سود 3598.80']] as const)(
    'in %s: one left-to-right run, three marked prices, named by the card’s own captions', (language, name) => {
      const html = markup({}, language)
      expect(html.match(/<bdi /g)).toHaveLength(1)
      expect(html).toContain('dir="ltr"')
      expect(html).toContain(`aria-label="${name}"`)
      expect([...html.matchAll(/data-price="(\w+)"/g)].map((match) => match[1])).toEqual(['entry', 'stop', 'target'])
      expect(html.replaceAll(/<[^>]+>/g, '')).toBe('E 3607.35SL 3611.63TP 3598.80')
    },
  )

  it('say nothing at all with no price, no symbol, or no definition of it', () => {
    expect(markup({ entry_price_scaled: null, stop_price_scaled: null, target_price_scaled: null }, 'en')).toBe('')
    expect(markup({ symbol: null }, 'en')).toBe('')
    expect(markup({}, 'en', [])).toBe('')
  })
})

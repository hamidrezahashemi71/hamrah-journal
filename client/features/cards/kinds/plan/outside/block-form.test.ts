import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

import { brokerMidnight } from '../../../../../../shared/broker-day.ts'
import { getCardKind } from '../../../../../../shared/card-kinds/index.ts'
import { readPlanBlock } from '../../../../../../shared/scan/plan-block.ts'
import { seedOfBlock } from '../../../../../../shared/scan/plan-block-seed.ts'
import type { Instrument } from '../../../../../../shared/schemas/instrument.ts'
import { LanguageContext } from '../../../../../app/locale/useWords.ts'
import { CardFormSupplyContext, type CardFormSupply } from '../../../CardFormSupply.ts'
import { KindLabelContext } from '../../../kindLabel.ts'
import type { CardSeed } from '../../types.ts'
import { PlanForm } from '../Form.tsx'

/**
 * **The plan form as a block opens it** (SCAN-2, D-1267; static markup, D-034) — from the text to the boxes, through the reader, the
 * seed and R3. Balance 19,900 at 1.00 %: 199.00 over a 4.40 stop is 0.45 lots, by hand. Red-proofed against this file alone:
 * `lotsRule` answering the block's lots whatever the journal's. The opening seed alone broken is not seen here — the form's first render
 * puts the size right (`useBlockLots`) — and is red in `blockLots.test.ts`.
 */
vi.mock('../../../../../design/Toast.tsx', async (original) => ({ ...(await original<object>()), useToast: () => () => undefined }))
vi.mock('../../../images/ImageDropZone.tsx', () => ({ ImageDropZone: () => null }))

const ACCOUNT = '00000000-0000-4000-8000-000000000001'
const GOLD = { account_id: ACCOUNT, symbol: 'XAUUSD', price_scale: 100, value_per_unit_minor: 10_000, lot_step: 1, min_lot: 1, risk_per_trade_bp: null } as unknown as Instrument
const supply: CardFormSupply = {
  accountId: ACCOUNT, instruments: [GOLD], balanceMinor: 1_990_000, currency: 'USD', thresholds: { riskPctMaxBp: 100, rrMinHundredths: 100 },
  exposure: { openPlans: [], todayLimit: null }, imagesOf: () => [], afterWrite: () => undefined,
}

function seedOf(...lines: string[]): CardSeed {
  const read = readPlanBlock(['HAMRAH-PLAN 2', 'symbol: XAUUSD', 'side: SHORT', 'entry: 3611.00', 'stop: 3615.40', 'target: 3606.60', ...lines, 'END'].join('\n'))
  if (read.read !== 'WHOLE') throw new Error(JSON.stringify(read))
  const judged = seedOfBlock(read.block, { instruments: [GOLD], setups: [], brokerNow: brokerMidnight('2026-12-23') + 36_000, login: '12345678', seenAt: '2026-12-23T08:00:00.000Z' })
  if (!judged.ok) throw new Error(JSON.stringify(judged.refusal))
  return { ...judged.seed, outside: judged.outside, outsideTerms: { lots: judged.lots, expiryDay: judged.expiryDay, brokerOffsetSeconds: 7_200 } }
}
const form = (seed: CardSeed): string => renderToStaticMarkup(createElement(LanguageContext, { value: 'fa' }, createElement(KindLabelContext, { value: 'plan' }, createElement(CardFormSupplyContext, { value: supply },
  createElement(PlanForm, { card: undefined, seed, day: '2026-12-23', definition: getCardKind('PLAN'), instruments: [GOLD], balanceMinor: 1_990_000, currency: 'USD', thresholds: supply.thresholds, exposure: supply.exposure, draftKey: 'x', onSubmit: () => Promise.resolve(), onCancel: () => undefined })))))
const boxes = (markup: string): string[] => [...markup.matchAll(/<input[^>]*value="([^"]*)"/g)].map((match) => match[1] ?? '')
const said = (markup: string): string | undefined => /<p[^>]*data-block-lots[^>]*>.*?<\/p>/.exec(markup)?.[0].replaceAll(/<[^>]+>|[\u2066-\u2069]/g, '')

describe('the plan form a block opened', () => {
  it('two targets, halves under the journal’s size: every figure of the block, and where it came from', () => {
    const markup = form(seedOf('target_2: 3602.20', 'lots_1: 0.12', 'lots_2: 0.08'))
    expect(boxes(markup)).toEqual(expect.arrayContaining(['3611.00', '3615.40', '3606.60', '3602.20', '0.20', '0.12']))
    expect(markup).toContain('data-outside="PLAN_BLOCK"')
    expect(said(markup)).toBe('بلوک 0.12 + 0.08 · ژورنال 0.45 · اعمال‌شده: بلوک')
  })

  it('halves above it: both lowered together to the journal’s 0.45, neither above the block’s', () => {
    const markup = form(seedOf('target_2: 3602.20', 'lots_1: 0.40', 'lots_2: 0.40'))
    expect(boxes(markup)).toEqual(expect.arrayContaining(['0.45', '0.23']))
    expect(boxes(markup)).not.toContain('0.80')
    expect(said(markup)).toBe('بلوک 0.40 + 0.40 · ژورنال 0.45 · اعمال‌شده: ژورنال (کمتر)')
  })

  it('no lots in the block: the journal’s own size and nothing said of lots; a plan he starts himself says nothing of a block', () => {
    const markup = form(seedOf())
    expect(boxes(markup)).toContain('0.45')
    expect(said(markup)).toBeUndefined()
    const own = form({ symbol: 'XAUUSD', direction: 'SHORT' })
    expect(own).not.toContain('data-outside')
    expect(own).not.toContain('data-block-lots')
  })
})

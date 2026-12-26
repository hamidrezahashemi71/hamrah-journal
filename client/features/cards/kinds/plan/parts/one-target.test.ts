import fs from 'node:fs'
import path from 'node:path'

import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { getCardKind } from '../../../../../../shared/card-kinds/index.ts'
import type { Card } from '../../../../../../shared/schemas/card.ts'
import type { Instrument } from '../../../../../../shared/schemas/instrument.ts'
import { makeCard } from '../../../../../../server/test-support/fixtures.ts'
import type { Language } from '../../../../../app/language.ts'
import { LanguageContext } from '../../../../../app/locale/useWords.ts'
import { CardFormSupplyContext, type CardFormSupply } from '../../../CardFormSupply.ts'
import { KindLabelContext } from '../../../kindLabel.ts'
import { RISK_WORDS } from '../../../risk/locale/index.ts'
import { PlanForm } from '../Form.tsx'
import { PlanView } from '../View.tsx'

/**
 * **A one-target plan is unchanged** (PLAN-PARTS-2, §P7): its open card and its form, drawn whole in both languages, held to
 * markup taken from the code of `c708a8f8`, before the second target existed. The form's one difference is the «+ هدف دوم»
 * press, taken out here by name. React's generated ids are left out: they count the tree, not the page.
 *
 * Beside it, what the second target takes off the card: the copy icons of the total and of the first target (D-1249).
 *
 * Red-proofs, this file alone: `figureIsCopied` always true; `PlanHalves`' lines drawn for a plan with no second target; the second target's row drawn closed.
 */
vi.mock('../../../../../design/Toast.tsx', async (original) => ({ ...(await original<object>()), useToast: () => () => undefined })) // its provider needs a page

vi.mock('../../../images/ImageDropZone.tsx', () => ({ ImageDropZone: () => null })) // it asks the browser for its clipboard

const FIXTURE = path.join(import.meta.dirname, 'one-target.fixture.json')
const account = '00000000-0000-4000-8000-000000000001'
const gold = { account_id: account, symbol: 'XAUUSD', price_scale: 100, value_per_unit_minor: 10_000, lot_step: 1, min_lot: 1, risk_per_trade_bp: null } as unknown as Instrument
const plan: Card = makeCard(account, {
  id: '00000000-0000-4000-8000-000000000002', kind: 'PLAN', symbol: 'XAUUSD', direction: 'LONG', body: 'Buy the retest.', day: '2026-12-15', occurred_at: '2026-12-15T11:00:00+03:30',
  entry_price_scaled: 415_000, stop_price_scaled: 414_000, target_price_scaled: 416_500, volume_lots_hundredths: 17, risk_pct_bp: 100, risk_input_mode: 'PERCENT', balance_at_plan_minor: 1_990_000,
})
const supply: CardFormSupply = {
  accountId: account, instruments: [gold], balanceMinor: 1_990_000, currency: 'USD', thresholds: { riskPctMaxBp: 100, rrMinHundredths: 150 },
  exposure: { openPlans: [], todayLimit: null }, imagesOf: () => [], afterWrite: () => undefined,
}

const drawn = (language: Language, what: 'card' | 'form', card: Card = plan): string => {
  const node = what === 'card'
    ? createElement(PlanView, { card, chip: { label: 'plan', color: 'PLAN' } as never, actions: null, media: null, instruments: [gold], currency: 'USD' } as never)
    : createElement(PlanForm, { card, day: card.day, definition: getCardKind('PLAN'), instruments: [gold], balanceMinor: 1_990_000, currency: 'USD', thresholds: supply.thresholds, exposure: supply.exposure, draftKey: 'x', onSubmit: () => Promise.resolve(), onCancel: () => undefined })
  const html = renderToStaticMarkup(createElement(LanguageContext, { value: language }, createElement(KindLabelContext, { value: 'plan' }, createElement(CardFormSupplyContext, { value: supply }, node))))
  return html.replaceAll(/_R_\w*_/g, '_R_').replaceAll(/(_[A-Za-z]+)_[0-9a-f]{6}/g, '$1').replace(/<span class="[^"]*add[^"]*"><button[^>]*data-target-two-add.*?<\/button><\/span>/, '')
}
const all = (): Record<string, string> => Object.fromEntries((['fa', 'en'] as const).flatMap((language) => (['card', 'form'] as const).map((what) => [`${language}.${what}`, drawn(language, what)])))

describe('a one-target plan', () => {
  beforeAll(() => { vi.useFakeTimers({ now: new Date('2026-12-15T09:00:00Z') }) })
  afterAll(() => { vi.useRealTimers() })

  it('is drawn as it was before the second target, card and form, in both languages', () => {
    expect(all()).toEqual(JSON.parse(fs.readFileSync(FIXTURE, 'utf8')))
  })
})

describe('the copy icons of an open plan', () => {
  const icons = (card: Card, language: Language): string[] =>
    [...drawn(language, 'card', card).matchAll(/<button[^>]*data-copy="[^"]*"[^>]*>/g)].map((match) => /aria-label="([^"]*)"/.exec(match[0])?.[1] ?? '')

  it.each(['fa', 'en'] as const)('stand by the entry and the stop alone once there are two targets, in %s', (language) => {
    const { volume, entry, stop, target } = RISK_WORDS[language].copy
    expect(icons(plan, language)).toEqual([volume, entry, stop, target])
    expect(icons({ ...plan, target2_price_scaled: 417_500, part1_lots_hundredths: 9 }, language)).toEqual([entry, stop])
  })
})

import { createElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { getCardKind, kindFilledFrom } from '../../../../../../shared/card-kinds/index.ts'
import type { Card } from '../../../../../../shared/schemas/card.ts'
import type { Instrument } from '../../../../../../shared/schemas/instrument.ts'
import { LanguageContext } from '../../../../../app/locale/useWords.ts'
import { CardFormSupplyContext, type CardFormSupply } from '../../../CardFormSupply.ts'
import { KindLabelContext } from '../../../kindLabel.ts'
import type { CardFormSaveProps } from '../../../useCardFormSave.ts'
import type * as SaveModule from '../../../useCardFormSave.ts'
import { formOf, slidesOf } from '../../index.ts'
import type { CardFormProps, CardSeed } from '../../types.ts'
import { PLAN_EXECUTOR_WORDS } from '../../../../plan-executor/locale/index.ts'
import { usePlanFormState } from '../usePlanFormState.ts'
import { FastPlan } from './FastPlan.tsx'
import { FAST_PLAN_WORDS } from './locale/index.ts'
import { OptionalSlide } from './OptionalSlide.tsx'
import { OPTIONAL, SIDE_PICKED, type OptionalSlide as Optional } from './slides.ts'

/**
 * **The slides make the card the form makes** (FAST-PLAN-1, D-1213) — static markup (D-034). What each layout hands the one save is
 * caught as it is handed, and asked for its payload: the same prices, size, play, rules and 1R mark, column for column.
 *
 * Red-proofs, this file alone: a payload of the slides' own; a side drawn as chosen before he pressed one; the send press
 * open on the first slide; the last press named a send where the account only saves;
 * an optional slide showing another's part, or a refusal it was not handed.
 */
const handed = vi.hoisted(() => ({ props: [] as CardFormSaveProps[] }))
vi.mock('../../../useCardFormSave.ts', async (original) => {
  const real = await original<typeof SaveModule>()
  return { ...real, useCardFormSave: (props: CardFormSaveProps) => { handed.props.push(props); return real.useCardFormSave(props) } }
})

const ACCOUNT = '00000000-0000-4000-8000-000000000002'
const instrument = (symbol: string, price_scale: number): Instrument => ({
  account_id: ACCOUNT, symbol, price_scale, value_per_unit_minor: 10_000, lot_step: 1, min_lot: 1, value_source: 'DEFAULT', confirmed_login: null, risk_per_trade_bp: null,
} as unknown as Instrument)
const INSTRUMENTS = [instrument('US30', 10), instrument('XAUUSD', 100)]
const SUPPLY: CardFormSupply = {
  accountId: ACCOUNT, instruments: INSTRUMENTS, balanceMinor: 1_000_000, currency: 'USD', thresholds: { riskPctMaxBp: null, rrMinHundredths: null },
  exposure: { openPlans: null, todayLimit: null }, imagesOf: () => [], afterWrite: () => undefined,
}
const PLAN = kindFilledFrom('ORDER', 'opening')?.id ?? 'PLAN'

const propsOf = (layout: string, seed?: CardSeed): CardFormProps => ({
  card: undefined, day: '2026-12-18', definition: getCardKind(PLAN), instruments: INSTRUMENTS, balanceMinor: 1_000_000, currency: 'USD', thresholds: SUPPLY.thresholds,
  exposure: SUPPLY.exposure, draftKey: `test:${layout}`, onSubmit: () => Promise.resolve(), onCancel: () => undefined, ...(seed === undefined ? {} : { seed }),
})
const markupOf = (node: ReactNode): string =>
  renderToStaticMarkup(createElement(LanguageContext, { value: 'fa' }, createElement(CardFormSupplyContext, { value: SUPPLY }, createElement(KindLabelContext, { value: 'پلن' }, node))))

function draw(layout: 'form' | 'slides', seed?: CardSeed): { markup: string; save: CardFormSaveProps } {
  const Layout = layout === 'form' ? formOf(PLAN) : slidesOf(PLAN)
  if (Layout === null) throw new Error('the kind has no slides')
  handed.props.length = 0
  const markup = markupOf(createElement(Layout, propsOf(layout, seed)))
  const save = handed.props.at(-1)
  if (save === undefined) throw new Error('nothing was handed to the save')
  return { markup, save }
}

const TYPED: CardSeed = { symbol: 'XAUUSD', direction: 'SHORT', entry_price_scaled: 415_000, stop_price_scaled: 415_600, target_price_scaled: 413_800 } satisfies Partial<Card>

// The main form asks the window for its clipboard and its size; this one has neither to give (D-034: no jsdom).
beforeAll(() => { vi.stubGlobal('window', { navigator: {}, matchMedia: () => ({ matches: false }) }) })
afterAll(() => { vi.unstubAllGlobals() })
beforeEach(() => { handed.props.length = 0 })

describe('one plan, two layouts', () => {
  it('both hand the save the same payload, column for column', () => {
    const form = draw('form', TYPED).save.buildPayload()
    expect(form).not.toBeNull()
    expect(form).toMatchObject({ symbol: 'XAUUSD', direction: 'SHORT', entry_price_scaled: 415_000, stop_price_scaled: 415_600, target_price_scaled: 413_800 })
    expect(draw('slides', TYPED).save.buildPayload()).toEqual(form)
  })

  it('keep the same draft, but for the side he pressed — the form’s always holds one', () => {
    const form = draw('form', TYPED).save.draftValues
    expect(draw('slides', TYPED).save.draftValues).toEqual({ ...form, [SIDE_PICKED]: '' })
  })
})

describe('the last press says what it does', () => {
  function Slides({ sends }: { sends: boolean }) {
    return createElement(FastPlan, { plan: usePlanFormState(propsOf('press', TYPED)), sends, checks: { settled: true, failing: [] }, riskWith: () => null })
  }
  const press = (sends: boolean): string => /data-fast-send[^>]*>([^<]*)</.exec(markupOf(createElement(Slides, { sends })))?.[1] ?? ''

  it('«ارسال به متاتریدر» where the account sends from the journal, «افزودن پلن» where it does not', () => {
    expect(press(true)).toBe('ارسال به متاتریدر')
    expect(press(false)).toBe('افزودن پلن')
  })

  it('in the executor’s own words — core copies them, for it may not import the module', () => {
    for (const language of ['en', 'fa'] as const) {
      const { send, checking } = FAST_PLAN_WORDS[language]
      expect({ send, checking }).toEqual({ send: PLAN_EXECUTOR_WORDS[language].send, checking: PLAN_EXECUTOR_WORDS[language].checking })
    }
  })
})

describe('the three optional slides', () => {
  const OWN = { cancel: 'data-plan-cancel-why', expiry: 'data-plan-cancel-expiry', invalidation: 'data-chips="plan-invalidation-kind"' } as const
  function Part({ at, errors }: { at: Optional; errors: Readonly<Record<string, string>> }) {
    return createElement(OptionalSlide, { at, accountId: ACCOUNT, box: usePlanFormState(propsOf('part', TYPED)).box, errors, onChanged: () => undefined, onExpiry: () => undefined })
  }
  const part = (at: Optional, errors: Readonly<Record<string, string>> = {}): string => markupOf(createElement(Part, { at, errors }))

  it.each([...OPTIONAL])('«%s» is its own part of the form’s box and no other, and says he may pass it', (at) => {
    const markup = part(at)
    expect(OPTIONAL.filter((one) => markup.includes(OWN[one]))).toEqual([at])
    expect(markup).toContain('اختیاری')
    expect(markup).not.toContain('role="alert"')
  })

  it.each([
    ['cancel', 'structural_cancel_price_scaled'], ['cancel', 'structural_cancel_reason'], ['expiry', 'plan_expiry_broker_minute'],
    ['invalidation', 'invalidation_kind'], ['invalidation', 'invalidation_level_scaled'],
  ] as const)('«%s» says what its column %s was refused for', (at, column) => {
    expect(part(at, { [column]: 'گفته شد' })).toContain('گفته شد')
  })
})

describe('the first slide', () => {
  it('asks the symbol: the account’s own, as a radio group, the one it opened on chosen', () => {
    const { markup } = draw('slides', { symbol: 'XAUUSD' })
    expect(markup).toContain('data-slide="symbol"')
    expect([...markup.matchAll(/aria-checked="(\w+)"[^>]*data-tile="(\w+)"/g)].map((hit) => [hit[2], hit[1]])).toEqual([['US30', 'false'], ['XAUUSD', 'true']])
  })

  it('chooses none of two by itself', () => {
    expect(draw('slides').markup).not.toContain('aria-checked="true"')
  })

  it('has no question of another slide, and its last press shut', () => {
    const { markup } = draw('slides', TYPED)
    expect(markup).not.toContain('<input')
    expect(/<button[^>]*data-fast-send[^>]*>/.exec(markup)?.[0]).toContain('disabled=""')
    expect(/<button[^>]*data-fast-previous[^>]*>/.exec(markup)?.[0]).toContain('disabled=""')
    expect(/<button[^>]*data-fast-next[^>]*>/.exec(markup)?.[0]).not.toContain('disabled')
  })
})

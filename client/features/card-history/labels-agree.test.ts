import { describe, expect, it } from 'vitest'

import { BODY_LABELS, FIELD_LABELS, VALUE_LABELS, type Label } from '../../../shared/card-revisions/labels.ts'
import { AUTHOR_WORDS } from '../cards/author/locale/index.ts'
import { BROKER_FACTS_WORDS } from '../cards/broker-facts/locale/index.ts'
import { BALANCE_KIND_WORDS } from '../cards/kinds/balance/locale/index.ts'
import { PYRAMID_WORDS } from '../cards/kinds/trade/pyramid/locale/index.ts'
import { REVIEW_WORDS } from '../cards/kinds/trade/review/locale/index.ts'
import { STOP_WORDS } from '../cards/kinds/trade/stops/locale/index.ts'
import { PLAN_PARTS_WORDS } from '../cards/kinds/plan/parts/locale/index.ts'
import { CARDS_WORDS } from '../cards/locale/index.ts'
import { RISK_WORDS } from '../cards/risk/locale/index.ts'
import { PLAN_CANCEL_WORDS } from '../plan-cancel/locale/index.ts'
import { PLAN_LINK_WORDS } from '../plan-link/locale/index.ts'
import { SCENARIO_WORDS } from '../scenarios/locale/index.ts'

/**
 * **The history names a field as the form names it** (FIELD-1E, his brief: no new names; D-606). The table in
 * `shared/card-revisions/labels.ts` is read by the server too (`day.md`), so it cannot import the client's words —
 * this holds each entry equal to the locale string it mirrors, in both languages. A label changed on the form fails
 * here, not later as a history that calls the field something else. The names §72 proposes have no form string yet.
 */
type Pair<T> = { readonly fa: T; readonly en: T }
const both = <T,>(pair: Pair<T>, pick: (words: T) => string): Label => ({ fa: pick(pair.fa), en: pick(pair.en) })

const MIRRORED: readonly (readonly [string, Label, Label])[] = [
  ['day', FIELD_LABELS.day, both(CARDS_WORDS, (w) => w.when.day)],
  ['occurred_at', FIELD_LABELS.occurred_at, both(CARDS_WORDS, (w) => w.when.happenedOn)],
  ['timeframe', FIELD_LABELS.timeframe, both(CARDS_WORDS, (w) => w.fields.timeframe)],
  ['profit_minor', FIELD_LABELS.profit_minor, both(CARDS_WORDS, (w) => w.result.profit)],
  ['loss_minor', FIELD_LABELS.loss_minor, both(CARDS_WORDS, (w) => w.result.loss)],
  ['symbol', FIELD_LABELS.symbol, both(RISK_WORDS, (w) => w.fields.symbol)],
  ['direction', FIELD_LABELS.direction, both(RISK_WORDS, (w) => w.fields.direction)],
  ['entry_price_scaled', FIELD_LABELS.entry_price_scaled, both(RISK_WORDS, (w) => w.position.entry)],
  ['stop_price_scaled', FIELD_LABELS.stop_price_scaled, both(RISK_WORDS, (w) => w.position.stop)],
  ['target_price_scaled', FIELD_LABELS.target_price_scaled, both(RISK_WORDS, (w) => w.position.target)],
  ['volume_lots_hundredths', FIELD_LABELS.volume_lots_hundredths, both(RISK_WORDS, (w) => w.fields.volumeLots)],
  ['target2_price_scaled', FIELD_LABELS.target2_price_scaled, both(PLAN_PARTS_WORDS, (w) => w.form.target2)],
  ['part1_lots_hundredths', FIELD_LABELS.part1_lots_hundredths, both(PLAN_PARTS_WORDS, (w) => w.form.part1)],
  ['risk_pct_bp', FIELD_LABELS.risk_pct_bp, both(RISK_WORDS, (w) => w.fields.riskPct)],
  ['from_plan_card_id', FIELD_LABELS.from_plan_card_id, both(PLAN_LINK_WORDS, (w) => w.label)],
  ['mt5_ticket', FIELD_LABELS.mt5_ticket, both(BALANCE_KIND_WORDS, (w) => w.ticket)],
  ['commission_minor', FIELD_LABELS.commission_minor, both(BROKER_FACTS_WORDS, (w) => w.commission)],
  ['swap_minor', FIELD_LABELS.swap_minor, both(BROKER_FACTS_WORDS, (w) => w.swap)],
  ['mt5_broker_time', FIELD_LABELS.mt5_broker_time, both(BROKER_FACTS_WORDS, (w) => w.brokerTime)],
  ['amount_minor', FIELD_LABELS.amount_minor, both(BALANCE_KIND_WORDS, (w) => w.amount)],
  ['close_stop_scaled', FIELD_LABELS.close_stop_scaled, both(STOP_WORDS, (w) => w.atClose)],
  ['close_target_scaled', FIELD_LABELS.close_target_scaled, both(STOP_WORDS, (w) => w.targetAtClose)],
  ['pyramid_id', FIELD_LABELS.pyramid_id, both(PYRAMID_WORDS, (w) => w.pyramid)],
  ['leg_index', FIELD_LABELS.leg_index, both(PYRAMID_WORDS, (w) => w.leg)],
  ['setup_id', FIELD_LABELS.setup_id, both(REVIEW_WORDS, (w) => w.setup.label)],
  ['checklist_answers', FIELD_LABELS.checklist_answers, both(REVIEW_WORDS, (w) => w.checklist.title)],
  ['plan_adherence', FIELD_LABELS.plan_adherence, both(REVIEW_WORDS, (w) => w.adherence.label)],
  ['mistake_tags', FIELD_LABELS.mistake_tags, both(REVIEW_WORDS, (w) => w.mistakes.label)],
  ['exit_price_scaled', FIELD_LABELS.exit_price_scaled, both(BROKER_FACTS_WORDS, (w) => w.exitPrice)],
  ['author', FIELD_LABELS.author, both(AUTHOR_WORDS, (w) => w.field)],
  ['author_source_id', FIELD_LABELS.author_source_id, both(AUTHOR_WORDS, (w) => w.label)],
  ['closed_volume_lots_hundredths', FIELD_LABELS.closed_volume_lots_hundredths, both(BROKER_FACTS_WORDS, (w) => w.closedPart)],
  ['order_type', FIELD_LABELS.order_type, both(BROKER_FACTS_WORDS, (w) => w.order)],
  ['scenario_label', FIELD_LABELS.scenario_label, both(SCENARIO_WORDS, (w) => w.label)],
  ['analysis_card_id', FIELD_LABELS.analysis_card_id, both(SCENARIO_WORDS, (w) => w.analysis)],
  // PLAN-CANCEL-1A (0079): the «لغو ساختاری» box's own words; the level and «چرا» take the card's word, «لغو ساختاری».
  ['plan_expiry_broker_minute', FIELD_LABELS.plan_expiry_broker_minute, both(PLAN_CANCEL_WORDS, (w) => w.box.expiry)],
  ['invalidation_kind', FIELD_LABELS.invalidation_kind, both(PLAN_CANCEL_WORDS, (w) => w.box.invalidation)],
  ['invalidation_level_scaled', FIELD_LABELS.invalidation_level_scaled, both(PLAN_CANCEL_WORDS, (w) => w.box.invalidationLevel)],
  ['body · entry', BODY_LABELS.entry, both(CARDS_WORDS, (w) => w.fields.entry)],
  ['body · note', BODY_LABELS.note, both(CARDS_WORDS, (w) => w.fields.note)],
  ['body · notes', BODY_LABELS.notes, both(RISK_WORDS, (w) => w.fields.notes)],
  ['LONG', VALUE_LABELS.direction?.LONG ?? { fa: '', en: '' }, both(RISK_WORDS, (w) => w.fields.long)],
  ['SHORT', VALUE_LABELS.direction?.SHORT ?? { fa: '', en: '' }, both(RISK_WORDS, (w) => w.fields.short)],
  ['YES', VALUE_LABELS.plan_adherence?.YES ?? { fa: '', en: '' }, both(REVIEW_WORDS, (w) => w.answer.YES)],
  ['PARTLY', VALUE_LABELS.plan_adherence?.PARTLY ?? { fa: '', en: '' }, both(REVIEW_WORDS, (w) => w.answer.PARTLY)],
  ['NO', VALUE_LABELS.plan_adherence?.NO ?? { fa: '', en: '' }, both(REVIEW_WORDS, (w) => w.answer.NO)],
  ['ORDER', VALUE_LABELS.stop_source?.ORDER ?? { fa: '', en: '' }, both(STOP_WORDS, (w) => w.source.ORDER)],
  ['RECORDER', VALUE_LABELS.stop_source?.RECORDER ?? { fa: '', en: '' }, both(STOP_WORDS, (w) => w.source.RECORDER)],
  ['TERMINAL_LOG', VALUE_LABELS.stop_source?.TERMINAL_LOG ?? { fa: '', en: '' }, both(STOP_WORDS, (w) => w.source.TERMINAL_LOG)],
]

describe('the history’s labels agree with the form’s', () => {
  it.each(MIRRORED)('%s', (_field, label, form) => {
    expect(label).toEqual(form)
  })

  it('composes the stops seen at startup from the card’s own two words', () => {
    expect(FIELD_LABELS.startup_stop_scaled.fa).toBe(`${RISK_WORDS.fa.position.stop} ${STOP_WORDS.fa.startup}`)
    expect(FIELD_LABELS.startup_target_scaled.fa).toBe(`${RISK_WORDS.fa.position.target} ${STOP_WORDS.fa.startup}`)
  })
})

import { getCardKind, type CardKindId } from '../card-kinds/index.ts'
import type { RevisionActor } from '../schemas/card-revision.ts'
import type { ClosureSource } from '../schemas/plan-closure.ts'
import { PLAN_CLOSURE_FIELD, PLAN_EXTENDED_FIELD, type TrackedField } from './fields.ts'

/**
 * **The names a card's history and `day.md` give its fields, its actors and its image lines** (FIELD-1E, D-606,
 * D-607) — one table, read by the accordion on the card and by the export on the server, so the two cannot disagree.
 *
 * **Every field label is the form's own word, or the card's where the form has none** (his brief: no new names) —
 * `client/features/card-history/labels-agree.test.ts` holds each against the locale string it mirrors, so a label
 * changed on the form is a failing test here, not a history that names the field differently. The fields no form and
 * no card names — broker facts only a sync writes — are proposed in `FARSI_COPY_REVIEW.md` §72 and marked so.
 */
export interface Label {
  readonly fa: string
  readonly en: string
}

export type LabelLanguage = keyof Label

/** «دستی» · «همگام‌سازی» · «بازیابی» · «سامانه» — his brief's own words for the badge. */
export const ACTOR_LABELS: Readonly<Record<RevisionActor, Label>> = {
  owner: { fa: 'دستی', en: 'By hand' },
  sync: { fa: 'همگام‌سازی', en: 'Sync' },
  restore: { fa: 'بازیابی', en: 'Restore' },
  system: { fa: 'سامانه', en: 'System' },
}

/** His brief's own words for an image line. */
export const IMAGE_LINE_LABELS: Readonly<Record<'added' | 'removed', Label>> = {
  added: { fa: 'تصویر اضافه شد', en: 'Image added' },
  removed: { fa: 'تصویر حذف شد', en: 'Image removed' },
}

/** A kind's text box, by the key its registry entry names (`bodyLabel`) — `cards/locale` and `risk/locale`'s words. */
export const BODY_LABELS: Readonly<Record<'entry' | 'note' | 'notes', Label>> = {
  entry: { fa: 'متن', en: 'Entry' },
  note: { fa: 'یادداشت', en: 'Note' },
  notes: { fa: 'توضیحات', en: 'Notes' },
}

/**
 * **A plan's closure, by every source the table knows** — typed by `ClosureSource`, so a source added to `plan_closures`
 * without its words does not compile (data-integrity-reviewer's minor 9, PLAN-CANCEL-1A).
 */
const CLOSURE_VALUE_LABELS: Readonly<Record<ClosureSource | 'MISSED', Label>> = {
  WITHDRAWN: { fa: 'کنار گذاشته شد', en: 'Withdrawn' },
  BROKER: { fa: 'در متاتریدر بسته شد', en: 'Closed by MetaTrader' },
  MISSED: { fa: 'از دست رفت', en: 'Missed' }, // GREEN-3 (0043), PROPOSED
  // UX-11A1 (0077), FARSI_COPY_REVIEW §135 APPROVED — the chip's own words.
  EXPIRED: { fa: 'منقضی شد', en: 'Expired' },
  LAPSED: { fa: 'بسته شد', en: 'Closed' },
  STRUCTURAL: { fa: 'لغو ساختاری', en: 'Structural cancel' }, // PLAN-CANCEL-1A (0079), §138, APPROVED 2026-11-20 — the chip's own words
}

/** `PROPOSED` marks a name proposed in §72 — no form or card names that field yet. */
export const FIELD_LABELS: Readonly<Record<Exclude<TrackedField, 'body'> | typeof PLAN_CLOSURE_FIELD | typeof PLAN_EXTENDED_FIELD, Label>> = {
  day: { fa: 'روز', en: 'Day' },
  occurred_at: { fa: 'زمان وقوع', en: 'Happened on' },
  timeframe: { fa: 'تایم‌فریم', en: 'Timeframe' },
  profit_minor: { fa: 'سود', en: 'Profit' },
  loss_minor: { fa: 'ضرر', en: 'Loss' },
  symbol: { fa: 'نماد', en: 'Symbol' },
  direction: { fa: 'جهت', en: 'Direction' },
  entry_price_scaled: { fa: 'قیمت ورود', en: 'Entry' },
  stop_price_scaled: { fa: 'حد ضرر', en: 'Stop' },
  target_price_scaled: { fa: 'حد سود', en: 'Target' },
  volume_lots_hundredths: { fa: 'حجم (لات)', en: 'Volume (lots)' },
  risk_input_mode: { fa: 'ریسک به', en: 'Risk entered as' }, // PROPOSED
  risk_pct_bp: { fa: 'ریسک %', en: 'Risk %' },
  plan_source: { fa: 'منبع پلن', en: 'Plan source' }, // PROPOSED
  from_plan_card_id: { fa: 'پلنی که از آن آمده', en: 'The plan it came from' },
  settles_card_id: { fa: 'معاملهٔ مربوط', en: 'Its trade' }, // PROPOSED
  mt5_ticket: { fa: 'تیکت', en: 'Ticket' },
  commission_minor: { fa: 'کمیسیون', en: 'Commission' },
  swap_minor: { fa: 'سواپ', en: 'Swap' },
  mt5_broker_time: { fa: 'زمان بروکر', en: 'Broker time' },
  amount_minor: { fa: 'مبلغ', en: 'Amount' },
  stop_source: { fa: 'منبع حد ضرر', en: 'Stop source' }, // PROPOSED
  stop_set_broker_time: { fa: 'ساعت ثبت حد ضرر (بروکر)', en: 'Stop set at (broker)' }, // PROPOSED
  startup_stop_scaled: { fa: 'حد ضرر دیده‌شده هنگام روشن شدن ثبت‌کننده', en: 'SL seen at startup' },
  startup_target_scaled: { fa: 'حد سود دیده‌شده هنگام روشن شدن ثبت‌کننده', en: 'TP seen at startup' },
  close_stop_scaled: { fa: 'حد ضرر هنگام بستن', en: 'Stop at close' },
  close_target_scaled: { fa: 'حد سود هنگام بستن', en: 'Target at close' },
  pyramid_id: { fa: 'پیرامید', en: 'Pyramid' },
  leg_index: { fa: 'پله', en: 'Leg' },
  setup_id: { fa: 'پلی', en: 'Play' }, // §124 Q1 (2026-11-20): the card's own word
  checklist_answers: { fa: 'چک‌لیست ورود', en: 'Entry checklist' },
  plan_adherence: { fa: 'طبق پلنم عمل کردم؟', en: 'Did I follow my plan?' },
  mistake_tags: { fa: 'اشتباه‌ها', en: 'Mistakes' },
  mt5_position_ticket: { fa: 'تیکت پوزیشن', en: 'Position ticket' }, // PROPOSED
  exit_price_scaled: { fa: 'قیمت خروج', en: 'Exit price' },
  exit_price_scale: { fa: 'مقیاس قیمت خروج', en: 'Exit price scale' }, // PROPOSED
  exit_reason: { fa: 'دلیل خروج', en: 'Exit reason' }, // PROPOSED
  order_type: { fa: 'سفارش', en: 'Order' }, // §122, PROPOSED — the card's own word (`BROKER_FACTS_WORDS.order`)
  risk_typed_minor: { fa: 'ریسک بعداً واردشده', en: 'Risk typed afterwards' }, // §126, PROPOSED — «تکمیل داده‌ها»'s and «آمار»'s own word (0071)
  author: { fa: 'نویسنده', en: 'Written by' },
  author_source_id: { fa: 'نام AI', en: 'AI name' },
  copied_from_account: { fa: 'کپی از حساب', en: 'Copied from account' }, // PROPOSED
  copied_from_day: { fa: 'کپی از روز', en: 'Copied from day' }, // PROPOSED
  mfe_price_scaled: { fa: 'MFE', en: 'MFE' },
  mae_price_scaled: { fa: 'MAE', en: 'MAE' },
  avg_exit_price_scaled: { fa: 'میانگین قیمت خروج', en: 'Average exit' }, // PROPOSED
  excursion_timeframe: { fa: 'تایم‌فریم MFE/MAE', en: 'MFE/MAE timeframe' }, // PROPOSED
  closed_volume_lots_hundredths: { fa: 'حجم بسته‌شده', en: 'Closed' },
  scenario_label: { fa: 'نام سناریو', en: 'Scenario name' },
  analysis_card_id: { fa: 'از تحلیل', en: 'From analysis' },
  entry_type: { fa: 'نوع ورود', en: 'Entry type' }, // PROPOSED
  exit_why: { fa: 'دلیل خروج (من)', en: 'Exit reason (mine)' }, // PROPOSED
  grade: { fa: 'درجهٔ پلن', en: 'Plan grade' }, // §100, PROPOSED
  analysis_symbol: { fa: 'نماد', en: 'Symbol' }, // §104, the #analysis form's own word
  live_of_card_id: { fa: 'معاملهٔ مربوط', en: 'Its trade' }, // §110, APPROVED 2026-11-03 — `settles_card_id`'s words: the trade it is of
  // PLAN-CANCEL-1A (0079), §138, APPROVED 2026-11-20 — the plan form's «لغو ساختاری» box's own words (`plan-cancel/locale`).
  structural_cancel_price_scaled: { fa: 'لغو ساختاری', en: 'Structural cancel' },
  structural_cancel_reason: { fa: 'چرای لغو ساختاری', en: 'Why it cancels' },
  plan_expiry_broker_minute: { fa: 'ساعت انقضا', en: 'Expiry time' },
  // PLAN-PARTS-2 (0096), §183, APPROVED 2026-12-26 — the plan form's own two words.
  target2_price_scaled: { fa: 'هدف دوم', en: 'Second target' },
  part1_lots_hundredths: { fa: 'حجم نیمهٔ اول', en: 'First half' },
  invalidation_kind: { fa: 'ابطال بعد از پر شدن', en: 'Invalidation after the fill' },
  invalidation_level_scaled: { fa: 'سطح ابطال', en: 'Invalidation level' },
  [PLAN_CLOSURE_FIELD]: { fa: 'وضعیت پلن', en: 'Plan status' }, // PROPOSED
  [PLAN_EXTENDED_FIELD]: { fa: 'تمدید (بروکر)', en: 'Extended (broker)' }, // §189 D, PROPOSED
}

/**
 * **A value's own words, where the form or the card already has them** — a direction, an answer, a stop's source, a
 * plan's closure. A value with none is shown as it is stored. `PROPOSED` as above.
 */
export const VALUE_LABELS: Readonly<Record<string, Readonly<Record<string, Label>>>> = {
  direction: { LONG: { fa: 'خرید', en: 'Long' }, SHORT: { fa: 'فروش', en: 'Short' } },
  plan_adherence: { YES: { fa: 'بله', en: 'Yes' }, PARTLY: { fa: 'تا حدی', en: 'Partly' }, NO: { fa: 'نه', en: 'No' } },
  author: { AI: { fa: 'AI', en: 'AI' } },
  stop_source: {
    ORDER: { fa: 'همراه سفارش ورود', en: 'with the opening order' },
    RECORDER: { fa: 'از ثبت‌کننده', en: 'from the recorder' },
    TERMINAL_LOG: { fa: 'از لاگ همین ترمینال', en: "from this terminal's log" },
  },
  risk_input_mode: { MONEY: { fa: 'مبلغ', en: 'Amount' }, PERCENT: { fa: 'درصد', en: 'Percent' } }, // PROPOSED
  plan_source: { PENDING_ORDER: { fa: 'سفارش معلق', en: 'Pending order' }, OPEN_POSITION: { fa: 'پوزیشن باز', en: 'Open position' } }, // PROPOSED
  exit_reason: { STOP: { fa: 'حد ضرر', en: 'Stop' }, TARGET: { fa: 'حد سود', en: 'Target' }, OTHER: { fa: 'دیگر', en: 'Other' } }, // PROPOSED
  /** GREEN-4 (0069): MetaTrader's own words, Latin in both languages — «سفارش: Stop» (his brief). §122, PROPOSED. */
  order_type: { MARKET: { fa: 'Market', en: 'Market' }, STOP: { fa: 'Stop', en: 'Stop' }, LIMIT: { fa: 'Limit', en: 'Limit' } },
  /** GREEN-3 (0043) — the plan form's and the sizing panel's chips read these, so a chip and its history line agree. PROPOSED. */
  entry_type: {
    SP2L_E1: { fa: 'SP2L E1', en: 'SP2L E1' }, SP2L_E2: { fa: 'SP2L E2', en: 'SP2L E2' },
    FIRST_TOUCH: { fa: 'تاچ اول', en: 'First touch' }, SECOND_ENTRY: { fa: 'ورود دوم (L2/H2)', en: 'Second entry (L2/H2)' },
    BREAKOUT_PULLBACK: { fa: 'پولبک بعد از شکست', en: 'Breakout pullback' }, BREAK_TEST: { fa: 'شکست و تست', en: 'Break & test' },
    FAILED_BREAKOUT: { fa: 'شکست ناموفق', en: 'Failed breakout' }, OTHER: { fa: 'دیگر', en: 'Other' },
  },
  /** GREEN-3 (0043) — the result form's chips read these. PROPOSED. */
  exit_why: {
    TARGET: { fa: 'حد سود', en: 'Target' }, STOP: { fa: 'حد ضرر', en: 'Stop' }, BE_STOP: { fa: 'سر به سر', en: 'Break-even stop' },
    PARTIAL: { fa: 'بخشی', en: 'Partial' }, RULE_SIGNAL: { fa: 'سیگنال قانون', en: 'Rule signal' },
    TIME_STOP: { fa: 'توقف زمانی', en: 'Time stop' }, NEWS: { fa: 'خبر', en: 'News' }, FEAR: { fa: 'ترس', en: 'Fear' },
    OTHER: { fa: 'دیگر', en: 'Other' },
  },
  /** PLAN-CANCEL-1A (0079): the box's two kinds, in the words of «قواعد اجرا» (§100). §138, APPROVED 2026-11-20. */
  invalidation_kind: { M5_CLOSE_BEYOND: { fa: 'بسته‌شدن M5', en: 'M5 close' }, TRADES_BEYOND: { fa: 'معامله', en: 'Trades' } },
  [PLAN_CLOSURE_FIELD]: CLOSURE_VALUE_LABELS,
}

/** An open plan, on the «وضعیت پلن» line (a closure's `from`, or a reopen's `to`). PROPOSED. */
export const PLAN_OPEN_LABEL: Label = { fa: 'باز', en: 'Open' }

/** A field's name in a card's history — `body` by the kind's own text box, a field no table names as itself. */
export function revisionFieldLabel(field: string, kind: CardKindId, language: LabelLanguage): string {
  if (field === 'body') return BODY_LABELS[getCardKind(kind).bodyLabel][language]
  return (FIELD_LABELS as Readonly<Record<string, Label>>)[field]?.[language] ?? field
}

/** A value's own words, or null when it has none. */
export function revisionValueLabel(field: string, value: string, language: LabelLanguage): string | null {
  return VALUE_LABELS[field]?.[value]?.[language] ?? null
}

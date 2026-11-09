import type { PrepLabel } from '../schemas/prep.ts'

/**
 * **The words the journal writes into the prep card and day.md** (PREP-1) — FARSI_COPY_REVIEW §115, PROPOSED. Stored
 * text, his language, like the morning card's (`server/domain/ai/morning-card.ts`): a card written keeps the words it
 * was written with, and a ruling changes the next one. Figures stay Latin (UX rule 5, P1).
 */
export const PREP_CARD_FA = {
  title: (symbol: string, brokerDay: string): string => `پرپ خودکار 09:30 — ${symbol} · ${brokerDay}`,
  labels: { UP: 'ترند صعودی', DOWN: 'ترند نزولی', RANGE: 'رنج' } satisfies Record<PrepLabel, string>,
  context: (label: string, ratio: string, move: string, atr5: string, atr1: string, bars: number): string =>
    `ساختار (اندیکاتور): ${label} · ${ratio} · ${move} ATR · ATR5 ${atr5} · ATR1 ${atr1} · ${String(bars)} میلهٔ M5`,
  levels: 'سطوح:',
  /** MM and RN are never an entry: what each is for, beside its price. */
  role: { MM: 'تارگت ساختاری', RN: 'مگنت' },
  news: 'خبر (±15 دقیقه، ساعت بروکر):',
  newsNone: 'خبر: امروز خبر پرتأثیری نیست',
  newsUnknown: 'خبر: نامعلوم',
  accountUnknown: 'حساب: نامعلوم',
  account: (budget: string, daily: string, total: string, halfRisk: string): string =>
    `حساب: بودجهٔ امروز ${budget} · تا سقف روزانه ${daily} · تا سقف کل ${total} · نصف ریسک (3% از پیک): ${halfRisk}`,
  halved: '(نصف)',
  yes: 'بله',
  no: 'نه',
  none: '—',
} as const

/** The day.md section (`server/domain/day-export/prep-text.ts`) — English headings with his Farsi, the house style. */
export const PREP_DAY_FA = {
  heading: '## Prep (پرپ)',
  done: 'پرپ انجام شد: بله',
  notDone: (missing: string): string => `پرپ انجام شد: نه — ${missing}`,
  missing: { CONFIRM: '«تأیید پرپ» زده نشد', CONTEXT: 'ساختار روز تعیین نشد', PLANS: 'هیچ #plan ی نوشته نشد' },
  differ: 'اختلاف محاسبه با اندیکاتور — یکی خطا دارد',
} as const

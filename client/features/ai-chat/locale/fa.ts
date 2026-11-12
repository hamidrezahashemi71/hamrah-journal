import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * §91 — **PROPOSED, for the owner's ruling** (AI-1A, D-795…). His own words from the brief and his inputs of
 * 2026-10-28: «گفت‌وگو», «در شبیه‌ساز خاموش است», «بودجهٔ امروز تمام شد», «پوزیشن باز — گفت‌وگو تا بسته شدن خاموش
 * است», «کلید ۷ روز دیگر منقضی می‌شود» (its 7 written Latin, UX rule 5), «کلید نامعتبر یا منقضی», «اعتبار API تمام
 * شده», «ذخیره به‌عنوان #analysis», «ساخت #plan». The rest are proposed. Figures are Latin.
 * §92 (AI-1B item 00): the key's four failure lines and the restart line, his words of 2026-10-28 23:11.
 * SIG-A item 00 (D-851): «تنظیمات ← اتصال‌ها» in NO_KEY / KEY_EXPIRED — the key moved there with UX-6B (D-820).
 */
const words: Words<typeof en> = {
  title: 'گفت‌وگو',
  open: 'باز کردن گفت‌وگو',
  meter: (used: string, budget: string): string => `${used} / ${budget}`,
  meterLabel: 'توکن مصرف‌شدهٔ امروز از بودجهٔ روزانه',
  gates: { MORNING: 'صبح', ALERT: 'هشدار — یک سؤال بله/خیر', EVENING: 'عصر', ANY: 'آزاد' },
  reasons: {
    SIM: 'در شبیه‌ساز خاموش است',
    NO_KEY: 'کلید API تنظیم نشده — تنظیمات ← اتصال‌ها',
    KEY_EXPIRED: 'کلید منقضی شده — کلید تازه را در تنظیمات ← اتصال‌ها وارد کنید',
    POSITION: 'پوزیشن باز — گفت‌وگو تا بسته شدن خاموش است',
    BUDGET: 'بودجهٔ امروز تمام شد',
    NO_WINDOW: 'ساعت مجاز معامله تعریف نشده — گفت‌وگوی صبح بدون آن باز نمی‌شود',
    OUTSIDE_GATES: 'الان بسته است — صبح پیش از ساعت مجاز، 10 دقیقه پس از هشدار قیمتِ یک پلن، و پس از «پایان روز» باز است',
    BUSY: 'پاسخ قبلی هنوز در راه است',
    NO_DAY: 'روز بروکر هنوز اندازه‌گیری نشده',
    KEY: 'کلید نامعتبر یا منقضی',
    CREDIT: 'اعتبار API تمام شده',
    OTHER: 'پاسخی نرسید — دوباره بفرستید',
    UNKNOWN_REF: 'شناسه‌ای در پیام به هیچ کارتی در این حساب نمی‌خورد — چیزی فرستاده نشد', // §120, PROPOSED (NOTE-1B)
  },
  unknownRefs: (refs: string): string => `در این حساب کارتی با شناسهٔ ${refs} نیست — چیزی فرستاده نشد. شناسه را در «…» کارت ببینید.`, // §120, PROPOSED
  expires: (days: number): string => (days === 0 ? 'کلید امروز منقضی می‌شود' : `کلید ${String(days)} روز دیگر منقضی می‌شود`),
  empty: 'از امروز بپرسید. فقط امروز فرستاده می‌شود.',
  placeholder: 'سؤالی دربارهٔ امروز… (Ctrl+V تصویر، Ctrl+Enter ارسال)',
  send: 'ارسال',
  sending: 'در حال پاسخ…',
  images: (count: number): string => `${String(count)} تصویر`,
  removeImage: 'برداشتن این تصویر',
  failed: 'ناتمام',
  saveAnalysis: 'ذخیره به‌عنوان #analysis',
  makePlan: 'ساخت #plan',
  trigger: 'شرط ورود',
  invalidation: 'ابطال',
  saved: 'ذخیره شد',
  saveError: 'ذخیره نشد.',
  imageTooLarge: 'تصویر بزرگ‌تر از 5 MB فرستاده نمی‌شود.',
  imageType: 'فقط PNG، JPEG، WebP یا GIF.',
  tooMany: 'حداکثر 4 تصویر.',
  loadError: 'گفت‌وگو خوانده نشد.',
  restart: 'سرور از این صفحه قدیمی‌تر است — ژورنال را دوباره راه‌اندازی کنید',
  morning: {
    button: 'کارت صبح',
    making: 'در حال نوشتن کارت صبح…',
    question: (symbol: string): string => `کارت صبح — ${symbol}`,
    sources: {
      PREV_DAY_HIGH: 'سقف دیروز',
      PREV_DAY_LOW: 'کف دیروز',
      SESSION_HIGH: 'سقف امروز تا الان',
      SESSION_LOW: 'کف امروز تا الان',
      TESTED_HIGH: 'سقف آزموده‌شده روی H1',
      TESTED_LOW: 'کف آزموده‌شده روی H1',
    },
    atMostTwo: 'حداکثر دو ناحیه را تأیید کنید.',
    refusedCard: 'ذخیره نشد: عددی در داده‌ها نبود',
    made: 'کارت صبح در روز ثبت شد.',
    reasons: {
      NOT_MORNING: 'کارت صبح فقط پیش از ساعت مجاز نوشته می‌شود',
      NO_LOGIN: 'لاگین MetaTrader با ساعت اندازه‌گیری‌شده نیست — داده‌ای برای خواندن نیست',
      NO_SYMBOL: 'نمادی برای کارت نیست — اول یک #plan یا #trade ثبت کنید',
      NO_BARS: (at: string | null): string => (at === null ? 'داده‌های MetaTrader خوانده نشد' : `داده‌های MetaTrader خوانده نشد (روز ${at})`),
      BUDGET_SHORT: 'بودجهٔ امروز برای کارت صبح کافی نیست',
      INVENTED: (figure: string | null): string => `کارت صبح رد شد: ${figure ?? '?'} در داده‌ها نیست`,
      UNREADABLE: 'کارت صبح رد شد: پاسخ در قالب کارت نبود',
      NO_SOURCE: 'منبع «Claude» برای امضای کارت نیست',
    },
  },
  // §97 (AI-1C) — APPROVED 2026-10-30. «پیش‌نویس مرور» and «پیش‌نویس Claude» are his words.
  evening: {
    button: 'پیش‌نویس مرور',
    making: 'در حال نوشتن پیش‌نویس…',
    question: 'پیش‌نویس مرور',
    made: 'پیش‌نویس مرور آماده است — در فرم «مرور روز».',
    inForm: 'در «مرور روز» ویرایش و ذخیره کنید.',
    refusedDraft: 'پیش‌نویس رد شد',
    best: 'بهترین کار امروز',
    mistake: 'بزرگ‌ترین اشتباه',
    tomorrow: 'یک کار برای فردا',
    reasons: {
      NOT_ENDED: 'پیش‌نویس مرور فقط پس از «پایان روز» نوشته می‌شود',
      NOT_EVENING: 'پنجرهٔ هشدار باز است — پیش‌نویس بعد از آن',
      NO_CARDS: 'امروز کارتی برای مرور نیست',
      BUDGET_SHORT: 'بودجهٔ امروز برای پیش‌نویس مرور کافی نیست',
      INVENTED: (figure: string | null): string => `پیش‌نویس رد شد: ${figure ?? '?'} در خروجی روز نیست`,
      REFS: 'پیش‌نویس رد شد: به معامله یا پلنی اشاره کرد که مال امروز نیست',
      UNREADABLE: 'پیش‌نویس رد شد: پاسخ در قالب پیش‌نویس نبود',
    },
  },
  settings: {
    title: 'گفت‌وگو (Claude)',
    // §95 — APPROVED 2026-10-29 (UX-6B).
    keyTitle: 'کلید Claude',
    intro: 'Claude فقط از سرور و با ژورنالِ امروز پرسیده می‌شود. کلید برای همهٔ حساب‌ها یکی است.',
    key: 'کلید API (از Console)',
    keyHint: 'فقط اینجا وارد کنید. کلیدی که جای دیگری چسبانده شده، سوخته حساب می‌شود.',
    keySet: (last4: string, expires: string): string => `ذخیره شده — …${last4}، انقضا ${expires}`,
    keyNone: 'هنوز کلیدی نیست.',
    /** UX-7 item 1 (§101): «کلید جدید», as the tokens' «توکن جدید» — the key itself is never shown (D-795). */
    replace: 'کلید جدید',
    expiresOn: 'تاریخ انقضا (از Console)',
    keySave: 'ذخیرهٔ کلید',
    keySaved: 'کلید ذخیره شد.',
    keyFormat: 'قالب کلید نادرست — با sk-ant- شروع می‌شود',
    keyDate: 'تاریخ انقضا لازم است',
    keySecrets: 'ذخیره در secrets ناموفق',
    keyServer: (code: number | null): string => (code === null ? 'سرور پاسخ نداد' : `سرور پاسخ نداد (کد ${String(code)})`),
    model: 'مدل',
    budget: 'بودجهٔ روزانه (توکن)',
    gates: 'قفل زمانی: صبح، هشدار، عصر',
    gatesHint: 'خاموش: هر وقت پوزیشنی باز نباشد.',
    saveError: 'ذخیره نشد.',
    loadError: 'تنظیمات گفت‌وگو خوانده نشد.',
  },
}

export default words

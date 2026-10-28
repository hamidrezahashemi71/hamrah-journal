import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * §91 — **PROPOSED, for the owner's ruling** (AI-1A, D-795…). His own words from the brief and his inputs of
 * 2026-10-28: «گفت‌وگو», «در شبیه‌ساز خاموش است», «بودجهٔ امروز تمام شد», «پوزیشن باز — گفت‌وگو تا بسته شدن خاموش
 * است», «کلید ۷ روز دیگر منقضی می‌شود» (its 7 written Latin, UX rule 5), «کلید نامعتبر یا منقضی», «اعتبار API تمام
 * شده», «ذخیره به‌عنوان #analysis», «ساخت #plan». The rest are proposed. Figures are Latin.
 * §92 (AI-1B item 00): the key's four failure lines and the restart line, his words of 2026-10-28 23:11.
 */
const words: Words<typeof en> = {
  title: 'گفت‌وگو',
  close: 'جمع کردن گفت‌وگو',
  rail: 'گفت‌وگو با Claude. برای باز کردن بزنید.',
  meter: (used: string, budget: string): string => `${used} / ${budget}`,
  meterLabel: 'توکن مصرف‌شدهٔ امروز از بودجهٔ روزانه',
  gates: { MORNING: 'صبح', ALERT: 'هشدار — یک سؤال بله/خیر', EVENING: 'عصر', ANY: 'آزاد' },
  reasons: {
    SIM: 'در شبیه‌ساز خاموش است',
    NO_KEY: 'کلید API تنظیم نشده — تنظیمات ← حساب',
    KEY_EXPIRED: 'کلید منقضی شده — کلید تازه را در تنظیمات ← حساب وارد کنید',
    POSITION: 'پوزیشن باز — گفت‌وگو تا بسته شدن خاموش است',
    BUDGET: 'بودجهٔ امروز تمام شد',
    NO_WINDOW: 'ساعت مجاز معامله تعریف نشده — گفت‌وگوی صبح بدون آن باز نمی‌شود',
    OUTSIDE_GATES: 'الان بسته است — صبح پیش از ساعت مجاز، 10 دقیقه پس از هشدار قیمتِ یک پلن، و پس از «پایان روز» باز است',
    BUSY: 'پاسخ قبلی هنوز در راه است',
    NO_DAY: 'روز بروکر هنوز اندازه‌گیری نشده',
    KEY: 'کلید نامعتبر یا منقضی',
    CREDIT: 'اعتبار API تمام شده',
    OTHER: 'پاسخی نرسید — دوباره بفرستید',
  },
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
  settings: {
    title: 'گفت‌وگو (Claude)',
    intro: 'Claude فقط از سرور و با ژورنالِ امروز پرسیده می‌شود. کلید برای همهٔ حساب‌ها یکی است.',
    key: 'کلید API (از Console)',
    keyHint: 'فقط اینجا وارد کنید. کلیدی که جای دیگری چسبانده شده، سوخته حساب می‌شود.',
    keySet: (last4: string, expires: string): string => `ذخیره شده — …${last4}، انقضا ${expires}`,
    keyNone: 'هنوز کلیدی نیست.',
    replace: 'جایگزینی',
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
    save: 'ذخیره',
    saving: 'در حال ذخیره…',
    saved: 'ذخیره شد.',
    saveError: 'ذخیره نشد.',
    loadError: 'تنظیمات گفت‌وگو خوانده نشد.',
  },
}

export default words

import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * His own tags and ★ (FIELD-1D) — `FARSI_COPY_REVIEW.md` §71, **PROPOSED**. «برچسب» is already §48's word for a
 * mistake tag; §71 asks him whether it serves here too. «حساب» and «تنظیمات» are approved words.
 */
const fa: Words<typeof en> = {
  star: 'ستاره زدن به این کارت',
  unstar: 'برداشتن ستاره',
  starError: 'ستاره ذخیره نشد.',
  menu: 'بیشتر',
  menuTags: 'برچسب‌ها',
  archived: 'بایگانی‌شده',
  manage: 'مدیریت برچسب‌ها…',
  // §164 (UX-13A, approved 2026-12-05 11:36): «جست‌وجو» spelled as the emoji box's (§143).
  search: 'جست‌وجوی برچسب',
  noMatch: 'برچسبی با این نام نیست.',
  noTags: 'هنوز برچسبی ندارید — در تنظیمات ← برچسب‌ها بسازید.',
  saveError: 'برچسب‌ها ذخیره نشد.',
  title: 'برچسب‌ها',
  intro: 'برچسب‌های خودتان برای هر کارت، کنار هشتگش — چند تا روی یک کارت. برچسبی را که بایگانی کنید از منو پنهان می‌شود و روی کارت‌هایی که دارندش می‌ماند.',
  name: 'نام',
  nameHint: 'حداکثر 20 نویسه.',
  colour: 'رنگ',
  emoji: 'ایموجی (اختیاری)',
  add: 'افزودن برچسب',
  save: 'ذخیره',
  cancel: 'انصراف',
  edit: 'ویرایش',
  saving: 'در حال ذخیره…',
  archive: 'بایگانی',
  restore: 'بازگردانی',
  archivedList: 'بایگانی‌شده‌ها',
  empty: 'هنوز برچسبی ندارید. اولی را بالا اضافه کنید.',
  nameTaken: 'برچسبی با این نام هست (بایگانی‌شده‌ها هم حساب‌اند — به‌جایش همان را بازگردانید).',
  nameProblem: 'نامی بین 1 تا 20 نویسه وارد کنید، بی فاصله در دو سرش.',
  emojiProblem: 'ایموجی حداکثر چند نویسه است.',
  // UX-11 item 21 — §143, APPROVED 2026-11-22
  picker: {
    box: 'ایموجی‌ها',
    search: 'جست‌وجو به انگلیسی',
    none: 'بدون ایموجی',
    nothing: 'ایموجی‌ای با این نام نیست.',
  },
  error: 'برچسب ذخیره نشد.',
  loadError: 'برچسب‌ها خوانده نشد.',
  colours: { jade: 'سبز', clay: 'قرمز', olive: 'زیتونی', gold: 'طلایی', blue: 'آبی', teal: 'فیروزه‌ای', violet: 'بنفش', slate: 'خاکستری' },
}

export default fa

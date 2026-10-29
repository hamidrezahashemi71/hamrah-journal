import type { Words } from '../../app/locale/words.ts'
import type en from './en.ts'

/** Approved by the owner in `FARSI_COPY_REVIEW.md` (D-162). `نگه‌داشتن` by R9. */
const fa = {
  loading: 'در حال بارگذاری…',
  tryAgain: 'دوباره امتحان کنید',
  cancel: 'انصراف',
  close: 'بستن',
  /** FIELD-1A — §68، تأییدشده 2026-10-18 (D-574). */
  discard: {
    title: 'تغییرات ذخیره نشده — بسته شود؟',
    close: 'بستن',
    keepEditing: 'ادامهٔ ویرایش',
  },
  backToAccounts: 'بازگشت به حساب‌ها',
  somethingWrong: 'مشکلی پیش آمد.',
  /** Approved by the owner in planning, 13b — `ظاهر` for the theme, `روشن`/`تیره` for its two settings. */
  preferences: {
    language: 'زبان',
    theme: 'ظاهر',
    light: 'روشن',
    dark: 'تیره',
    /** UX-3 — §46، پیشنهادی؛ «ظاهر»، «روشن» و «تیره» واژه‌های تأییدشدهٔ خودش‌اند. */
    toLight: 'تغییر به ظاهر روشن',
    toDark: 'تغییر به ظاهر تیره',
    // WRAP-1 — واژهٔ خودش (۲۰۲۶-۱۰-۱۴).
    reload: 'بارگذاری دوباره',
  },
  /** UX-3 — §46، پیشنهادی. */
  step: {
    increase: 'افزایش',
    decrease: 'کاهش',
  },
  requestFailed: (status: number): string => `درخواست ناموفق بود (${String(status)})`,
  delete: {
    keep: 'نگه‌داشتن',
    deleting: 'در حال حذف…',
    counting: 'در حال شمارش آنچه حذف می‌شود…',
    cannotUndo: 'این کار برگشت‌پذیر نیست.',
    countError: 'شمارش آنچه حذف می‌شود ممکن نشد:',
  },
  // §94 — PROPOSED (UX-6A).
  hint: 'راهنما',
  // §95 — APPROVED 2026-10-29 (UX-6B).
  toast: {
    close: 'بستن',
  },
} satisfies Words<typeof en>

export default fa

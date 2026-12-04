import type { Words } from '../../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * Settings → the account → «اعلان‌ها» (DESK-NOTIFY-1, D-1097) — `FARSI_COPY_REVIEW.md` §150 rows 1, 5–7, **APPROVED 2026-11-24**. The
 * load error is the Settings blocks' own (approved); the save error is §150 row 19, **APPROVED 2026-11-25** as he worded it.
 */
const fa: Words<typeof en> = {
  title: 'اعلان‌ها',
  fill: {
    label: 'صدای پر شدن پلن',
    on: 'روشن — وقتی سفارش یک پلن پر شود، صدایی کوتاه و یادداشتی در گوشهٔ صفحه.',
    off: 'خاموش — پر شدن فقط روی کارتش نوشته می‌شود.',
  },
  // §159 rows 1–3 — APPROVED by the owner 2026-12-04, as proposed (ORDER-END-1 part 2, D-1138).
  orderEnd: {
    label: 'اعلان پایان سفارش پلن بدون پر شدن',
    on: 'روشن — وقتی سفارش یک پلن بدون پر شدن تمام شود، صدایی آرام و یادداشتی در گوشهٔ صفحه و در صفحهٔ روز؛ خودش بسته می‌شود.',
    off: 'خاموش — پایان سفارش فقط روی پلنش نوشته می‌شود.',
  },
  loadError: 'این تنظیمات خوانده نشد.',
  saveError: 'تنظیم ذخیره نشد — همان‌طور که بود ماند.',
}

export default fa

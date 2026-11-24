import type { Words } from '../../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * Settings → the account → «اعلان‌ها» (DESK-NOTIFY-1, D-1097) — `FARSI_COPY_REVIEW.md` §150 rows 1, 5–7, **PROPOSED**. The
 * load error is the Settings blocks' own (approved); the save error is new and rides with §150.
 */
const fa: Words<typeof en> = {
  title: 'اعلان‌ها',
  fill: {
    label: 'صدای پر شدن پلن',
    on: 'روشن — وقتی سفارش یک پلن پر شود، صدایی کوتاه و یادداشتی در گوشهٔ صفحه.',
    off: 'خاموش — پر شدن فقط روی کارتش نوشته می‌شود.',
  },
  loadError: 'این تنظیمات خوانده نشد.',
  saveError: 'کلید ذخیره نشد — همان‌طور که بود ماند.',
}

export default fa

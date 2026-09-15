import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/** Approved by the owner in `FARSI_COPY_REVIEW.md` §7 (D-162). The title is the toolbar button's. */
const fa = {
  title: 'محاسبهٔ حجم',
  note: 'چیزی اینجا ذخیره نمی‌شود. با بستن پاک می‌شود.',
  accountSize: 'اندازهٔ حساب',
  ofAccount: 'از حساب',
  accountSizeError: 'اندازهٔ حساب را به مبلغی بیشتر از صفر وارد کنید، مثلاً 10000.00.',
} satisfies Words<typeof en>

export default fa

import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * Approved by the owner in `FARSI_COPY_REVIEW.md` §7 (D-162). The title is the toolbar button's. The last three are
 * §56, PROPOSED 2026-10-13 (PLAN-1) — as the plan he approved that day wrote them, and still his to correct.
 */
const fa = {
  title: 'محاسبهٔ حجم',
  note: 'چیزی اینجا ذخیره نمی‌شود. با بستن پاک می‌شود.',
  accountSize: 'اندازهٔ حساب',
  ofAccount: 'از حساب',
  accountSizeError: 'اندازهٔ حساب را به مبلغی بیشتر از صفر وارد کنید، مثلاً 10000.00.',
  toPlan: 'ساخت پلن از این محاسبه',
  toPlanNeeds: 'اول نماد، ورود، حد ضرر و حجم را وارد کنید.',
  planSaved: 'پلن ذخیره شد. می‌توانید سناریوی دیگری حساب کنید.',
} satisfies Words<typeof en>

export default fa

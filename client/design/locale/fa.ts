import type { Words } from '../../app/locale/words.ts'
import type en from './en.ts'

/** Approved by the owner in `FARSI_COPY_REVIEW.md` (D-162). */
const fa = {
  loading: 'در حال بارگذاری…',
  tryAgain: 'دوباره امتحان کنید',
  cancel: 'انصراف',
  backToAccounts: 'بازگشت به حساب‌ها',
} satisfies Words<typeof en>

export default fa

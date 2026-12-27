import type { Words } from '../../../app/locale/words.ts'
import type en from './extend-en.ts'

/** `extend-en.ts` in Farsi — `FARSI_COPY_REVIEW.md` §189 D, APPROVED 2026-12-27; `noRoom` in his own wording. */
const extend: Words<typeof en> = {
  press: 'تمدید…',
  title: 'تمدید پلن',
  until: 'ارسال دوباره تا (بروکر)',
  untilError: 'ساعت بروکر به شکل HH:MM',
  confirm: 'تمدید و باز کردن ارسال',
  lapses: 'اگر ارسال نشود، 15 دقیقه بعد بسته می‌شود.',
  noRoom: 'از روز بروکر دیگر زمانی برای سفارش نمانده است.',
  refused: 'این پلن دیگر تمدید نمی‌شود.',
  dealsUnread: 'معامله‌های امروز بعد از پایان سفارش هنوز خوانده نشده‌اند. چند لحظه بعد دوباره بزنید.',
  sendByHand: 'پلن دوباره باز شد. از دکمهٔ ارسال روی کارت بفرستید.',
}

export default extend

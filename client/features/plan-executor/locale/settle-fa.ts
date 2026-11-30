import type { Words } from '../../../app/locale/words.ts'
import type en from './settle-en.ts'

/** `settle-en.ts` in Farsi — `FARSI_COPY_REVIEW.md` §152, APPROVED 2026-11-30; «گذاشته نشد» and «تکلیفش را روشن کرد» are his words of 2026-11-25 15:48. */
const settle: Words<typeof en> = {
  ask: 'اگر در متاتریدر هست یا نیست، بگویید:',
  there: 'در متاتریدر هست',
  notThere: 'در متاتریدر نیست',
  ticket: 'شمارهٔ سفارش در متاتریدر',
  record: 'ثبت',
  lastRead: (time: string) => `آخرین خواندن معامله‌ها ${time}`,
  noRead: 'معامله‌ها از آن پس خوانده نشده',
  maybe: ' — شاید گذاشته شده باشد',
  looking: (read: string) => ` · ژورنال دنبالش می‌گردد (${read})`,
  foundByJournal: (time: string) => ` · ژورنال در متاتریدر پیدایش کرد ${time}`,
  seenByJournal: (time: string) => ` · ژورنال در متاتریدر دیدش ${time}`,
  foundByYou: (time: string) => ` · به گفتهٔ شما ${time}`,
  notPlacedByJournal: (time: string) => `گذاشته نشد — ژورنال در متاتریدر نیافت ${time}`,
  notPlacedByYou: (time: string) => `گذاشته نشد — به گفتهٔ شما ${time}`,
  unwatched: 'اجراکننده شرط‌های این سفارش را نمی‌پاید — «لغو و ارسال دوباره» آن را به دیدش برمی‌گرداند.',
  unwatchedPast: ' پس از ساعت لغوش، روزِ متوقف هم آن را برنمی‌دارد.',
  already: 'ژورنال همین حالا از روی متاتریدر تکلیفش را روشن کرد — گفتهٔ شما ثبت نشد.',
  notThatOrder: 'این سفارش در آخرین خواندن معامله‌ها سفارشِ این پلن نیست — شماره را ببینید، یا پس از خواندن بعدی دوباره بزنید.',
  notAsRead: 'گفتهٔ شما ثبت نشد: آخرین خواندن معامله‌ها با آن نمی‌خواند — خط پلن را ببینید و پس از خواندن بعدی دوباره بزنید.',
  held: (order: string, card: string) => `سفارش ${order} در متاتریدر هست ولی در کارت ${card} ثبت شده — اول آن کارت را روشن کنید.`,
}

export default settle

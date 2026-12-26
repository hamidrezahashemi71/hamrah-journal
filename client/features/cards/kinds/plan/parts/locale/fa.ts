import type { Words } from '../../../../../../app/locale/words.ts'
import type en from './en.ts'

/** APPROVED 2026-12-26 — `FARSI_COPY_REVIEW.md` §183. The card's two lines are the plan's own (SCAN-2_PLAN §P6). */
const fa = {
  form: {
    add: '+ هدف دوم',
    remove: 'حذف هدف دوم',
    target2: 'هدف دوم',
    part1: 'حجم نیمهٔ اول',
    part2: 'حجم نیمهٔ دوم',
  },
  refuse: {
    empty: 'هدف دوم را بنویسید یا آن را حذف کنید.',
    needsFirst: 'اول جهت و حد سود را مشخص کنید.',
    notBeyond: { LONG: 'هدف دوم باید بالاتر از حد سود باشد.', SHORT: 'هدف دوم باید پایین‌تر از حد سود باشد.' },
    needsTotal: 'اول حجم پلن را بنویسید.',
    emptyHalf: 'حجم نیمهٔ اول را بنویسید.',
    range: 'حجم نیمهٔ اول باید کمتر از حجم کل باشد.',
    tooSmall: 'این حجم برای دو نیمه کم است.',
  },
  card: {
    half: { 1: 'نیمهٔ اول', 2: 'نیمهٔ دوم' },
    stopByHand: 'پس از هدف اول، حد ضرر نیمهٔ دوم را خودتان به نقطهٔ ورود ببرید — اجراکننده پوزیشن باز را تغییر نمی‌دهد.',
    notDrawn: 'هدف دوم روی چارت متاتریدر کشیده نمی‌شود.',
  },
} satisfies Words<typeof en>

export default fa

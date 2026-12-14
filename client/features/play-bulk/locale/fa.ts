import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../app/locale/isolate.ts'
import type en from './en.ts'

/** §172 — PROPOSED (2026-12-15). «تغییر گروهی پلی» and «واگرد» are his words; every count and code is isolated, Latin digits. */
const n = (count: number): ReactNode => ltr(String(count))

const words: typeof en = {
  open: 'تغییر گروهی پلی…',
  title: 'تغییر گروهی پلی',
  account: (name: ReactNode) => sentence('حساب: ', name),
  refs: 'کدهای کارت',
  refsNote: (count: number) => sentence('هر چیزی جز کد کارت نادیده گرفته می‌شود — ', n(count), ' کد خوانده شد.'),
  ignored: (list: ReactNode) => sentence('کد کارت نیست، نادیده گرفته شد: ', list),
  target: 'پلی مقصد',
  pickTarget: 'پلی مقصد را انتخاب کنید',
  preview: 'پیش‌نمایش',
  summary: {
    codes: (read: number, found: number) => sentence(n(read), ' کد · ', n(found), ' پیدا شد'),
    moves: (cards: number, play: ReactNode, trades: number, plans: number) => sentence(n(cards), ' کارت به ', play, ' می‌رود (', n(trades), ' معامله، ', n(plans), ' پلن)'),
  },
  afterClose: (count: number) => sentence(n(count), ' معاملهٔ بسته «پلی پس از بستن» خوانده می‌شوند — «آمار» آن‌ها را جدا می‌شمارد.'),
  olderThan: (play: ReactNode, day: string, count: number) => sentence(play, ' در ', ltr(day), ' ساخته شد؛ ', n(count), ' کارت از آن قدیمی‌ترند.'),
  offList: (name: ReactNode) => sentence(name, ' در فهرست پلی‌های این حساب نیست — هر معاملهٔ منتقل‌شده «پلی خارج از فهرست» خوانده می‌شود.'),
  head: {
    pulled: (count: number) => sentence('همراه آمده (', n(count), ')'),
    unchanged: (count: number) => sentence('تغییر نمی‌کنند (', n(count), ')'),
    already: (play: ReactNode, count: number) => sentence('از قبل در ', play, ' (', n(count), ')'),
    changing: (count: number) => sentence('تغییر می‌کنند (', n(count), ')'),
  },
  why: {
    plan: (ref: string) => sentence('پلن ', ltr(ref)),
    trade: (ref: string) => sentence('معاملهٔ ', ltr(ref)),
    leg: (leg: number, ref: string) => sentence('پایهٔ ', n(leg), ' پوزیشن ', ltr(ref)),
    legFollows: (leg: number, ref: string) => sentence('پایهٔ ', n(leg), ' پوزیشن ', ltr(ref), ' — از پایهٔ ', n(1), ' پیروی می‌کند'),
  },
  reason: {
    NOT_FOUND: 'کارتی با این کد نیست',
    OTHER_ACCOUNT: (name: ReactNode) => sentence('کارتِ حساب ', name, ' — فقط کارت‌های این حساب عوض می‌شوند'),
    BINNED: 'در سطل',
    BINNED_MEMBER: (ref: string) => sentence(ltr(ref), ' در سطل است و بدون این پلی برمی‌گردد — اول آن را برگردانید یا برای همیشه پاک کنید'),
    NO_PLAY: (kind: ReactNode) => sentence(kind, ' پلی ندارد'),
    RETIRED: (play: ReactNode) => sentence(play, ' کنار گذاشته شده — پلی‌ای را انتخاب کنید که هنوز معامله می‌کنید'),
    OPEN: 'هنوز باز است — روی خود کارت عوض کنید',
    NO_TRADE: 'پلنی بدون معامله — روی خود کارت عوض کنید',
    CHECKLIST: (play: ReactNode) => sentence('پاسخ‌های چک‌لیست ', play, ' را دارد — روی خود کارت عوض کنید'),
    GROUP: (ref: string) => sentence('فقط همراه ', ltr(ref), ' عوض می‌شود، که عوض نمی‌شود'),
    TWIN: 'کارتِ بازیکن مکانیکی',
    TOO_MANY: (max: number) => sentence('در هر تغییر حداکثر ', n(max), ' کارت'),
    SIM: 'در شبیه‌ساز نه — ساعتش به عقب برمی‌گردد',
  },
  confirm: (count: number) => sentence('تغییر پلی ', n(count), ' کارت'),
  stale: 'از پیش‌نمایش تا حالا چیزی عوض شد — دوباره ببینید.',
  done: (count: number, play: ReactNode) => sentence('پلی ', n(count), ' کارت به ', play, ' تغییر کرد'),
  saveError: 'پلی‌ها عوض نشدند',
  undo: 'واگرد',
  last: (when: string, count: number, play: ReactNode) => sentence('آخرین تغییر گروهی: ', ltr(when), ' · ', n(count), ' کارت به ', play),
  undone: (count: number) => sentence('آخرین تغییر گروهی برگردانده شد (', n(count), ' کارت)'),
  undoError: 'تغییر برگردانده نشد',
  held: {
    CHANGED: (list: ReactNode) => sentence('واگرد نمی‌شود — پلی این کارت‌ها از آن پس عوض شده: ', list),
    BINNED: (list: ReactNode) => sentence('واگرد نمی‌شود — در سطل‌اند: ', list),
    CHECKLIST: (list: ReactNode) => sentence('واگرد نمی‌شود — این کارت‌ها حالا پاسخ چک‌لیست دارند؛ اول پاکشان کنید: ', list),
  },
  joined: (list: ReactNode) => sentence('این کارت‌ها پس از تغییر به گروه پیوستند و پلی تازه را نگه داشتند: ', list),
}

export default words

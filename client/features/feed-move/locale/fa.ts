import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../app/locale/isolate.ts'
import type en from './en.ts'

/** §170, APPROVED 2026-12-14 (as proposed). A count of seconds is isolated, as on the detach's strip. */
const words: typeof en = {
  up: 'یک ردیف بالاتر',
  down: 'یک ردیف پایین‌تر',
  mark: 'جابه‌جا کرده‌اید — خارج از ترتیب زمان',
  moved: (seconds: number): ReactNode => sentence('جابه‌جا شد · ', ltr(String(seconds)), ' ثانیه'),
  undone: 'به جای قبلی برگشت',
  refused: {
    NESTED: 'اول از کارت مادر جدایش کنید، بعد جابه‌جا کنید.',
    HOLDS_RECORD: 'زیر این کارت معامله یا نتیجه است — اول آن را جدا کنید، بعد این را جابه‌جا کنید.',
    FILTERED: 'فیلتر روشن است — برای جابه‌جایی پاکش کنید.',
    DAY_CHANGED: 'روز در این فاصله عوض شد — دوباره نگاه کنید و جابه‌جا کنید.',
    NO_ROOM: 'در همین نقطه جا نمانده — اول یک ردیف آن‌طرف‌تر بگذارید.',
  },
}

export default words

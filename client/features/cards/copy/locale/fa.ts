import { createElement, type ReactNode } from 'react'

import { ltr, sentence } from '../../../../app/locale/isolate.ts'
import type { Words } from '../../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * `FARSI_COPY_REVIEW.md` §50 — «کپی کارت», **«جای‌گذاری کارت»** (not «چسباندن») and «کپی از … · …» are **the owner's
 * choices (2026-10-12)**. The other rows were not asked: **PROPOSED**, his to correct.
 *
 * The account's name is his own word and may be Latin, so it is isolated in its own direction; the day is a date.
 */
const fa: Words<typeof en> = {
  copy: 'کپی کارت',
  copied: 'کپی شد — در هر روزِ هر حسابی جای‌گذاری کنید',
  paste: 'جای‌گذاری کارت',
  pasteTitle: (firstLine: string): string => `جای‌گذاری کارت — «${firstLine}»`,
  pasting: 'در حال جای‌گذاری…',
  gone: 'کارتِ کپی‌شده دیگر وجود ندارد، پس چیزی جای‌گذاری نشد.',
  error: 'کارت جای‌گذاری نشد.',
  from: (account: string, day: string): ReactNode => sentence('کپی از ', createElement('bdi', null, account), ' · ', ltr(day)),
}

export default fa

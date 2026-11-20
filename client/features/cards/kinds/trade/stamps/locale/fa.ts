import type { Words } from '../../../../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * `FARSI_COPY_REVIEW.md` §78 — **APPROVED by the owner, 2026-10-21** (GREEN-1's plan). The session names are §76's own
 * («لندن», «نیویورک», «همپوشانی لندن/نیویورک»); the phrases are his brief's. Numerals stay Latin.
 */
const words: Words<typeof en> = {
  session: { asia: 'آسیا', london: 'لندن', overlap: 'همپوشانی لندن/نیویورک', new_york: 'نیویورک' },
  toNyOpen: (minutes: number) => `${String(minutes)} دقیقه تا باز شدن نیویورک`,
  tradeNo: (n: number) => `معاملهٔ ${String(n)}`,
  streak: (marks: string) => `قبلی: ${marks}`,
  mark: { W: 'سود', L: 'ضرر', B: 'سربه‌سر' },
  markJoin: '، ',
  planAge: (minutes: number) => `پلن ${String(minutes)} دقیقه قبل از ورود`,
  noPlan: 'بدون پلن',
  sinceLoss: (minutes: number) => `${String(minutes)} دقیقه بعد از آخرین ضرر`,
  mood: (name: string) => `حال: ${name}`,
  // APPROVED with the EXEC-1 plan, 2026-10-23 (FARSI_COPY_REVIEW §82).
  entrySource: { PLAN_EXECUTOR: 'از پلن', MANUAL: 'دستی' },
  // SURVIVE-1 — FARSI_COPY_REVIEW §89, PROPOSED: his brief's «فردا: بله/در خطر», and «ستاپ خارج از فهرست».
  tomorrow: { yes: 'فردا: بله', at_risk: 'فردا: در خطر', no: 'فردا: نه', unknown: 'فردا: نامشخص' },
  setupOutside: 'پلی خارج از فهرست', // §124 Q1, APPROVED 2026-11-20
}

export default words

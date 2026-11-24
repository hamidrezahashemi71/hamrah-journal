import type { RefusalCode } from './protocol.ts'

/**
 * **What an EA refusal says, for the page and the server's desktop window alike** (EXEC-CANCEL-1) — one table, as
 * `TIP_ANSWER_WORDS` is the tip card's and the rotation window's (MENTOR-1B), so the card's line and the window never name
 * a refusal differently (D-1088). Moved unchanged from the plan executor's two locale files, which reference it: the refusal codes
 * of spec §4.2 (`FARSI_COPY_REVIEW.md` §82, APPROVED with the EXEC-1 plan), the terminal's own retcodes (WRAP-3-LIVE item 1,
 * D-761) and the code's suffix. Pure: no clock, no language read — the caller hands the table of the language it speaks.
 */
export interface RefusalWords {
  readonly refusals: Readonly<Record<RefusalCode, string>>
  readonly terminalRefusals: Readonly<Record<TerminalRetcode, string>>
  readonly retcode: (code: number) => string
}

/**
 * The retcodes the terminal itself answers with (WRAP-3-LIVE item 1, D-761) — said as what they are, never as «بروکر
 * نپذیرفت»: 10027 is the «Algo Trading» button, seen live on 2026-10-27; **10031 is no connection to the broker's server**
 * (TRADE_RETCODE_CONNECTION) — his refused cancel of 2026-11-23 12:26 (EXEC-CANCEL-1, D-1088). Every other retcode is the
 * broker's.
 */
export const TERMINAL_RETCODES = [10_017, 10_018, 10_019, 10_025, 10_027, 10_031] as const
export type TerminalRetcode = (typeof TERMINAL_RETCODES)[number]
const isTerminal = (code: number): code is TerminalRetcode => (TERMINAL_RETCODES as readonly number[]).includes(code)

export const REFUSAL_WORDS: { readonly en: RefusalWords; readonly fa: RefusalWords } = {
  en: {
    refusals: {
      BAD_FILE: 'the request file was damaged', BAD_TOKEN: 'wrong token', WRONG_LOGIN: 'another account is open in MetaTrader',
      STALE: 'the request arrived too late', DUPLICATE_ID: 'a repeated id', UNKNOWN_SYMBOL: 'the symbol is not in MetaTrader',
      NO_SL: 'no stop', NO_TP: 'no target', SL_WRONG_SIDE: 'stop on the wrong side', TP_WRONG_SIDE: 'target on the wrong side',
      TOO_CLOSE: 'closer to the price than allowed', LOTS_INVALID: 'invalid lots', LOTS_ABOVE_MAX: 'lots above the executor’s cap',
      RISK_ABOVE_MAX: 'risk above the executor’s cap', MAX_PENDINGS: 'pending orders at their limit', EXPIRY_INVALID: 'invalid expiry',
      DISABLED: 'the executor is switched off', SEND_FAILED: 'the broker refused it',
    },
    terminalRefusals: {
      10017: 'Trading is disabled on this account in MetaTrader', 10018: 'The market is closed', 10019: 'Not enough margin',
      10025: 'There was nothing to change', 10027: 'Algo Trading is off in MetaTrader (Ctrl+E)',
      // §148 (EXEC-CANCEL-1, D-1088), APPROVED with the plan 2026-11-23.
      10031: 'MetaTrader had no connection to the broker’s server',
    },
    retcode: (code: number) => ` (code ${String(code)})`,
  },
  fa: {
    refusals: {
      BAD_FILE: 'فایل درخواست خراب بود', BAD_TOKEN: 'توکن نادرست', WRONG_LOGIN: 'حساب دیگری در متاتریدر باز است',
      STALE: 'درخواست دیر رسید', DUPLICATE_ID: 'شناسهٔ تکراری', UNKNOWN_SYMBOL: 'نماد در متاتریدر نیست',
      NO_SL: 'حد ضرر ندارد', NO_TP: 'حد سود ندارد', SL_WRONG_SIDE: 'حد ضرر سمت اشتباه', TP_WRONG_SIDE: 'حد سود سمت اشتباه',
      TOO_CLOSE: 'نزدیک‌تر از حد مجاز به قیمت', LOTS_INVALID: 'حجم نامعتبر', LOTS_ABOVE_MAX: 'حجم بیش از سقف اجراکننده',
      RISK_ABOVE_MAX: 'ریسک بیش از سقف اجراکننده', MAX_PENDINGS: 'سفارش‌های معلق به سقف رسیده', EXPIRY_INVALID: 'زمان انقضا نامعتبر',
      DISABLED: 'اجراکننده خاموش است', SEND_FAILED: 'بروکر نپذیرفت',
    },
    terminalRefusals: {
      10017: 'معامله روی این حساب در متاتریدر غیرفعال است', 10018: 'بازار بسته است', 10019: 'مارجین کافی نیست',
      10025: 'تغییری برای ثبت نبود', 10027: 'الگو تریدینگ در متاتریدر خاموش است (Ctrl+E)',
      // §148 (EXEC-CANCEL-1, D-1088), APPROVED with the plan 2026-11-23.
      10031: 'متاتریدر به سرور بروکر وصل نبود',
    },
    retcode: (code: number) => ` (کد ${String(code)})`,
  },
}

/**
 * **A refusal in words** — a send's or a cancel's alike: its code's own words; a SEND_FAILED with MetaTrader's retcode says
 * what that code is — the terminal's own by name, any other as the broker's — and the code itself after it.
 */
export function refusalWordsOf(code: RefusalCode, retcode: number | null, words: RefusalWords): string {
  if (code !== 'SEND_FAILED' || retcode === null) return words.refusals[code]
  const said = isTerminal(retcode) ? words.terminalRefusals[retcode] : words.refusals.SEND_FAILED
  return `${said}${words.retcode(retcode)}`
}

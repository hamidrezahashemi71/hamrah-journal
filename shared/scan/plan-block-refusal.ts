import { cutTo, REFUSAL_MAX } from './outside-text.ts'

/**
 * **Why a block was refused, as a fact, and its sentence in both languages** (SCAN-2, D-1264; `FARSI_COPY_REVIEW.md` §189) — one
 * table for the page's paste and the plan folder's rows. **Every piece of his text in one is cleaned and cut before it gets here**
 * (`pieceOf`), and the sentence is the journal's own.
 *
 * A sentence is parts: his words, and the figures and keys that run left to right inside a Farsi line. The page isolates each
 * (`ltr()`); a stored line is the parts joined.
 */
export type RefusedWhy =
  | { readonly why: 'TOO_LONG' | 'SECOND_BLOCK' | 'NO_END' | 'SECOND_END' | 'LOTS_WITH_TWO' | 'NO_CLOCK' }
  // A file of the plan folder alone (`server/scan/inbox-judge.ts`).
  | { readonly why: 'NOT_TEXT' | 'NO_BLOCK' | 'HALF_WRITTEN' }
  | { readonly why: 'VERSION'; readonly version: string }
  | { readonly why: 'NOT_A_PAIR'; readonly text: string }
  | { readonly why: 'UNKNOWN_KEY'; readonly key: string; readonly version: number }
  | { readonly why: 'REPEATED' | 'EMPTY' | 'MISSING'; readonly key: string }
  | { readonly why: 'CHARACTERS'; readonly key: string; readonly text: string }
  | { readonly why: 'FORM'; readonly key: string; readonly text: string; readonly form: string }
  | { readonly why: 'WITHOUT'; readonly key: string; readonly needed: string }
  // Judged against the account, its symbols, its plays and the broker's clock (`plan-block-seed.ts`).
  | { readonly why: 'NO_SYMBOL'; readonly symbol: string }
  | { readonly why: 'DECIMALS'; readonly key: string; readonly text: string; readonly decimals: number }
  | { readonly why: 'SIZE'; readonly key: string; readonly text: string }
  | { readonly why: 'OFF_STEP'; readonly key: string; readonly text: string; readonly step: string }
  | { readonly why: 'NO_PLAY' | 'PLAY_VERSIONS'; readonly play: string }
  | { readonly why: 'OTHER_LOGIN'; readonly login: string }
  | { readonly why: 'NOT_TODAY' | 'PASSED'; readonly at: string }

export interface BlockRefusal {
  /** The line of the pasted text, or of the file, counted from 1; null when it is about the whole. */
  readonly line: number | null
  readonly why: RefusedWhy
}

/** A figure, a key or a piece of his text: it runs left to right, whatever the line does. */
export interface LtrPart { readonly ltr: string }
export type RefusalPart = string | LtrPart
const l = (text: string): LtrPart => ({ ltr: text })

type Say = (refusal: RefusedWhy) => readonly RefusalPart[]

const en: Say = (one) => {
  switch (one.why) {
    case 'TOO_LONG': return ['the text is longer than 8 KB']
    case 'SECOND_BLOCK': return ['a second block starts here — copy one']
    case 'NO_END': return ['the block has no END']
    case 'SECOND_END': return ['a second END']
    case 'LOTS_WITH_TWO': return ['lots with two targets — give lots_1 and lots_2']
    case 'NO_CLOCK': return ['the broker’s clock is not known now, so its expiry cannot be checked']
    case 'NOT_TEXT': return ['the file is not UTF-8 text']
    case 'NO_BLOCK': return ['the file holds no «', l('HAMRAH-PLAN'), '» block']
    case 'HALF_WRITTEN': return ['the file was left half written (it has no END)']
    case 'VERSION': return ['this block is version ', l(one.version), '; this journal reads versions 1 and 2']
    case 'NOT_A_PAIR': return ['not a «key: value» line: ', l(one.text)]
    case 'UNKNOWN_KEY': return [l(one.key), ' is not a key of version ', l(String(one.version))]
    case 'REPEATED': return [l(one.key), ' is given twice']
    case 'EMPTY': return [l(one.key), ' has no value']
    case 'MISSING': return [l(one.key), ' is missing']
    case 'CHARACTERS': return [l(one.key), ' holds a character that is not allowed: ', l(one.text)]
    case 'FORM': return [l(one.key), ' cannot be read: ', l(one.text), ' — expected ', l(one.form)]
    case 'WITHOUT': return [l(one.key), ' without ', l(one.needed)]
    case 'NO_SYMBOL': return ['this account does not define the symbol ', l(one.symbol)]
    case 'DECIMALS': return [l(one.key), ' has too many decimals: ', l(one.text), ' — this symbol has ', l(String(one.decimals))]
    case 'SIZE': return [l(one.key), ' is not a figure the journal can hold: ', l(one.text)]
    case 'OFF_STEP': return [l(one.key), ' is not on this symbol’s lot step (', l(one.step), '): ', l(one.text)]
    case 'NO_PLAY': return ['no play of yours is named ', l(one.play)]
    case 'PLAY_VERSIONS': return [l(one.play), ' has more than one version — give play_version']
    case 'OTHER_LOGIN': return ['this block is for account ', l(one.login)]
    case 'NOT_TODAY': return ['its expiry is not on the broker’s today: ', l(one.at)]
    case 'PASSED': return ['its expiry has passed: ', l(one.at)]
  }
}

const fa: Say = (one) => {
  switch (one.why) {
    case 'TOO_LONG': return ['متن از ', l('8 KB'), ' بلندتر است']
    case 'SECOND_BLOCK': return ['بلوک دومی از این‌جا شروع می‌شود — فقط یکی را کپی کنید']
    case 'NO_END': return ['بلوک ', l('END'), ' ندارد']
    case 'SECOND_END': return [l('END'), ' دو بار آمده است']
    case 'LOTS_WITH_TWO': return [l('lots'), ' با دو هدف — ', l('lots_1'), ' و ', l('lots_2'), ' را بنویسید']
    case 'NO_CLOCK': return ['ساعت بروکر اکنون معلوم نیست، پس انقضای بلوک سنجیده نمی‌شود']
    case 'NOT_TEXT': return ['فایل متنِ ', l('UTF-8'), ' نیست']
    case 'NO_BLOCK': return ['در فایل بلوک «', l('HAMRAH-PLAN'), '» نیست']
    case 'HALF_WRITTEN': return ['فایل نیمه‌کاره ماند (', l('END'), ' ندارد)']
    case 'VERSION': return ['این بلوک نسخهٔ ', l(one.version), ' است؛ این ژورنال نسخه‌های 1 و 2 را می‌خواند']
    case 'NOT_A_PAIR': return ['این خط به شکل «', l('key: value'), '» نیست: ', l(one.text)]
    case 'UNKNOWN_KEY': return [l(one.key), ' از کلیدهای نسخهٔ ', l(String(one.version)), ' نیست']
    case 'REPEATED': return [l(one.key), ' دو بار آمده است']
    case 'EMPTY': return [l(one.key), ' مقدار ندارد']
    case 'MISSING': return [l(one.key), ' نیامده است']
    case 'CHARACTERS': return ['نویسه‌ای در ', l(one.key), ' هست که پذیرفته نیست: ', l(one.text)]
    case 'FORM': return [l(one.key), ' خوانده نمی‌شود: ', l(one.text), ' — باید به شکل ', l(one.form), ' باشد']
    case 'WITHOUT': return [l(one.key), ' بدون ', l(one.needed)]
    case 'NO_SYMBOL': return ['نماد ', l(one.symbol), ' در این حساب تعریف نشده است']
    case 'DECIMALS': return ['رقم‌های اعشار ', l(one.key), ' بیش از اندازه است: ', l(one.text), ' — این نماد ', l(String(one.decimals)), ' رقم دارد']
    case 'SIZE': return [l(one.key), ' عددی نیست که ژورنال بتواند نگه دارد: ', l(one.text)]
    case 'OFF_STEP': return [l(one.key), ' روی گام لات این نماد (', l(one.step), ') نیست: ', l(one.text)]
    case 'NO_PLAY': return ['پلی‌ای به نام ', l(one.play), ' ندارید']
    case 'PLAY_VERSIONS': return [l(one.play), ' بیش از یک نسخه دارد — ', l('play_version'), ' را بنویسید']
    case 'OTHER_LOGIN': return ['این بلوک برای حساب ', l(one.login), ' است']
    case 'NOT_TODAY': return ['انقضای بلوک در امروزِ بروکر نیست: ', l(one.at)]
    case 'PASSED': return ['انقضای بلوک گذشته است: ', l(one.at)]
  }
}

const SAY = { en, fa } as const
const LINE = { en: (n: number): readonly RefusalPart[] => ['line ', l(String(n)), ': '], fa: (n: number): readonly RefusalPart[] => ['خط ', l(String(n)), ': '] } as const

export const refusalParts = (refusal: BlockRefusal, language: 'en' | 'fa'): readonly RefusalPart[] => [
  ...(refusal.line === null ? [] : LINE[language](refusal.line)), ...SAY[language](refusal.why),
]

/** The sentence as one line — what a row of the plan folder keeps: at most 300 characters, no control in it. */
export const refusalLine = (refusal: BlockRefusal, language: 'en' | 'fa'): string =>
  cutTo(refusalParts(refusal, language).map((part) => (typeof part === 'string' ? part : part.ltr)).join(''), REFUSAL_MAX)

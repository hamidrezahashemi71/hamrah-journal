/**
 * **Text as a search compares it** — case, the Arabic and Persian spellings of «ی» and «ک», and the zero-width non-joiner
 * do not decide a match, and runs of space are one: «تنظیمات» typed with an Arabic yeh still finds it. Settings' search
 * (UX-6B) and the lesson library's (MENTOR-1A) read through this one function.
 */
export const foldForSearch = (text: string): string =>
  text.toLocaleLowerCase().replace(/\u064a/g, '\u06cc').replace(/\u0643/g, '\u06a9').replace(/\u200c/g, '').replace(/\s+/g, ' ').trim()

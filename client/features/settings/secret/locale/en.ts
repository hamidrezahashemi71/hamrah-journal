/**
 * A secret's value in Settings → «اتصال‌ها» (UX-7 item 1, D-846) — `FARSI_COPY_REVIEW.md` §101, PROPOSED with the UX-7
 * plan and approved with it. The executor's token and the Telegram bot token; the Claude key is never shown (D-795).
 */
const en = {
  show: 'Show the token',
  hide: 'Hide the token',
  copy: 'Copy the token',
  copied: 'Copied',
  copyFailed: 'Not copied — the browser refused.',
  revealFailed: (why: string): string => `Could not read the token: ${why}`,
  /** Opens the box for a replacement — saved once, as before. */
  replace: 'New token',
}

export default en

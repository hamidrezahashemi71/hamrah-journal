import type { ReactNode } from 'react'

/** Telegram, the third alert transport (5L-D part C) — `FARSI_COPY_REVIEW.md` §61, APPROVED 2026-10-14. */
const en = {
  title: 'Telegram',
  intro: 'Alerts of the levels you choose are also sent to your Telegram, by this journal, beside the Windows notification and the phone. The bot token is kept on this computer only — in no backup and no export.',
  token: 'Bot token',
  tokenHint: 'From BotFather, like 123456789:AAH….',
  tokenSet: (last4: string): string => `A token is set (…${last4}). Leave the box empty to keep it.`,
  tokenError: 'Enter the token as BotFather gave it, like 123456789:AAH….',
  chatId: 'Chat id',
  chatIdHint: 'Your own chat with the bot, like 123456789 — or @channel.',
  chatIdError: 'Enter a number like 123456789, or @channel.',
  proxy: 'Proxy (optional)',
  proxyHint: 'An HTTP proxy, like http://127.0.0.1:10809. Empty: no proxy.',
  proxyError: 'Enter an address like http://127.0.0.1:10809, with no name or password in it.',
  levels: 'Send these levels',
  level: { 1: 'Level 1 — day-view lines', 2: 'Level 2 — warnings', 3: 'Level 3 — the hard limits' } as Record<1 | 2 | 3, string>,
  /** WRAP-2 item 1 — `FARSI_COPY_REVIEW.md` §64. The two languages are named by `LANGUAGE_NAMES`, in their own script. */
  language: 'Message language',
  appLanguage: 'The app’s current language',
  save: 'Save',
  saving: 'Saving…',
  saved: 'Saved.',
  saveError: 'The settings were not saved.',
  needsToken: 'Enter a bot token first.',
  test: 'Send a test',
  testing: 'Sending…',
  testSent: 'Sent. Check Telegram.',
  testFailed: (error: string): ReactNode => `Not sent: ${error}.`,
  remove: 'Turn Telegram off',
  removed: 'Telegram is off: the token is removed from this computer.',
  loadError: 'Telegram’s settings could not be read.',
}

export default en

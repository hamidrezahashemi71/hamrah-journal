import { useEffect, useState, type FormEvent, type ReactNode } from 'react'

import { TelegramChatIdSchema, TelegramProxySchema, TelegramTokenSchema, type TelegramLanguage, type TelegramView } from '../../../../shared/schemas/telegram-settings.ts'
import type { AlertLevel } from '../../../../shared/schemas/alert-event.ts'
import { LANGUAGE_NAMES } from '../../../app/language.ts'
import { useErrorText, useLanguage, useWords } from '../../../app/locale/useWords.ts'
import { useResource } from '../../../app/useResource.ts'
import { Button, Field, TextInput, useToast } from '../../../design/index.ts'
import { COMMON_WORDS } from '../../../design/locale/index.ts'
import { SecretValue } from '../secret/SecretValue.tsx'
import { readTelegram, removeTelegram, reportAppLanguage, revealTelegramToken, saveTelegram, testTelegram } from './api.ts'
import { TELEGRAM_WORDS } from './locale/index.ts'
import styles from '../Settings.module.css'

const LEVELS: readonly AlertLevel[] = [1, 2, 3]
/** «زبان پیام‌ها» (WRAP-2 item 1): his three choices, the app's language first as the default. */
const LANGUAGES: readonly TelegramLanguage[] = ['app', 'fa', 'en']

/**
 * **Telegram, on the Settings page** (5L-D part C, owner's brief 2026-10-14): his bot token and chat id, an optional
 * HTTP proxy, which alert levels go there (his default: 2 and 3), and «تست ارسال».
 *
 * **The token box is never filled back.** Once one is set the page knows only its last four characters; an empty box
 * keeps it. What a test or a failed send says comes from the server, with the token masked there.
 *
 * **In Settings → «اتصال‌ها»** since UX-6B (D-820), saved by its own button: everything here lives in the secrets file
 * beside the token, so no other write ever carries any of it. What a press did is a toast (D-818).
 */
export function TelegramSection() {
  const words = useWords(TELEGRAM_WORDS)
  const view = useResource((signal) => readTelegram(signal), [])

  return (
    <section className={styles.section} aria-labelledby="telegram-title" data-telegram>
      <div className={styles.head}>
        <h2 className={styles.title} id="telegram-title">{words.title}</h2>
      </div>
      <p className={styles.intro}>{words.intro}</p>
      {view.error !== null && <p className={styles.error} role="alert">{words.loadError}</p>}
      {view.data !== null && <TelegramForm view={view.data} />}
    </section>
  )
}

function TelegramForm({ view: first }: { view: TelegramView }) {
  const words = useWords(TELEGRAM_WORDS)
  const common = useWords(COMMON_WORDS)
  const errorText = useErrorText()
  const appLanguage = useLanguage()
  const [view, setView] = useState(first)
  const [form, setForm] = useState({ token: '', chatId: first.configured ? first.chat_id : '', proxy: first.configured ? (first.proxy_url ?? '') : '', levels: first.levels, language: first.language })
  const [shown, setShown] = useState(false)
  /** «توکن جدید» pressed: the box is open for a replacement, over the set token's line (UX-7 item 1, D-846). */
  const [replacing, setReplacing] = useState(false)
  /** Each save draws the token's line afresh, so a token he had shown is not left on screen by it (data-integrity-reviewer). */
  const [saves, setSaves] = useState(0)
  const say = useToast()
  const [busy, setBusy] = useState<'save' | 'test' | 'remove' | null>(null)
  useEffect(() => { setView(first) }, [first])

  const problems = {
    token: form.token !== '' && !TelegramTokenSchema.safeParse(form.token).success ? words.tokenError : !view.configured && form.token === '' ? words.needsToken : undefined,
    chatId: TelegramChatIdSchema.safeParse(form.chatId).success ? undefined : words.chatIdError,
    proxy: form.proxy === '' || TelegramProxySchema.safeParse(form.proxy).success ? undefined : words.proxyError,
  }
  const change = (next: Partial<typeof form>): void => {
    setForm({ ...form, ...next })
  }

  /** One press, one toast: what it did, or why it did not (`failed` — a test Telegram refused is a failure too). */
  async function act(press: 'save' | 'test' | 'remove', run: () => Promise<{ line: ReactNode; failed: boolean }>): Promise<void> {
    setBusy(press)
    try {
      const { line, failed } = await run()
      say({ key: 'telegram', tone: failed ? 'error' : 'success', text: line })
    } catch (cause: unknown) {
      say({ key: 'telegram', tone: 'error', text: errorText(cause, words.saveError) })
    } finally {
      setBusy(null)
    }
  }

  const save = (event?: FormEvent<HTMLFormElement>): void => {
    event?.preventDefault()
    setShown(true)
    if (Object.values(problems).some((problem) => problem !== undefined)) return
    void act('save', async () => {
      // The app's language now, so «زبان فعلی اپ» is right from this save on, even before any switch (WRAP-2).
      await reportAppLanguage(appLanguage)
      setView(await saveTelegram({ token: form.token, chat_id: form.chatId, proxy_url: form.proxy, levels: [...form.levels].sort(), language: form.language }))
      setSaves((count) => count + 1)
      setForm((current) => ({ ...current, token: '' }))
      setReplacing(false)
      return { line: words.saved, failed: false }
    })
  }
  const test = (): void => {
    void act('test', async () => {
      const outcome = await testTelegram()
      return outcome.ok ? { line: words.testSent, failed: false } : { line: words.testFailed(outcome.error === 'no-token' ? words.needsToken : outcome.error), failed: true }
    })
  }
  const remove = (): void => {
    void act('remove', async () => {
      setView(await removeTelegram())
      return { line: words.removed, failed: false }
    })
  }
  const error = (problem: string | undefined) => (shown && problem !== undefined ? { error: problem } : {})

  return (
    <form className={styles.form} onSubmit={save} noValidate data-telegram-form>
      {view.configured && !replacing ? (
        // Set: masked, with an eye and a copy that read it on his press only; an empty box in the save keeps it (D-553).
        <SecretValue key={saves} label={words.token} last4={view.token_last4} reveal={revealTelegramToken} onReplace={() => { setReplacing(true) }} marker="telegram" />
      ) : (
        <Field label={words.token} {...(view.configured ? { note: words.tokenSet(view.token_last4) } : { hint: words.tokenHint })} {...error(problems.token)}>
          {({ id, describedBy, invalid }) => (
            <TextInput id={id} aria-describedby={describedBy} invalid={invalid} dir="ltr" type="password" autoComplete="off" value={form.token} data-telegram-field="token" autoFocus={replacing} onChange={(event) => { change({ token: event.target.value.trim() }) }} />
          )}
        </Field>
      )}
      <div className={styles.pair}>
        <Field label={words.chatId} hint={words.chatIdHint} {...error(problems.chatId)}>
          {({ id, describedBy, invalid }) => (
            <TextInput id={id} aria-describedby={describedBy} invalid={invalid} dir="ltr" value={form.chatId} data-telegram-field="chat-id" onChange={(event) => { change({ chatId: event.target.value.trim() }) }} />
          )}
        </Field>
        <Field label={words.proxy} hint={words.proxyHint} {...error(problems.proxy)}>
          {({ id, describedBy, invalid }) => (
            <TextInput id={id} aria-describedby={describedBy} invalid={invalid} dir="ltr" value={form.proxy} data-telegram-field="proxy" onChange={(event) => { change({ proxy: event.target.value.trim() }) }} />
          )}
        </Field>
      </div>
      <fieldset className={styles.levels}>
        <legend className={styles.meta}>{words.levels}</legend>
        {LEVELS.map((level) => (
          <label key={level} className={styles.tick}>
            <input type="checkbox" checked={form.levels.includes(level)} data-telegram-level={level}
              onChange={(event) => { change({ levels: event.target.checked ? [...form.levels, level] : form.levels.filter((one) => one !== level) }) }} />
            <span>{words.level[level]}</span>
          </label>
        ))}
      </fieldset>
      <fieldset className={styles.levels}>
        <legend className={styles.meta}>{words.language}</legend>
        {LANGUAGES.map((language) => (
          <label key={language} className={styles.tick}>
            <input type="radio" name="telegram-language" checked={form.language === language} data-telegram-language={language}
              onChange={() => { change({ language }) }} />
            <span>{language === 'app' ? words.appLanguage : LANGUAGE_NAMES[language]}</span>
          </label>
        ))}
      </fieldset>
      <div className={styles.inline}>
        <Button type="submit" variant="primary" disabled={busy !== null} data-telegram-save>{busy === 'save' ? words.saving : words.save}</Button>
        <Button variant="secondary" disabled={busy !== null || !view.configured} data-telegram-test onClick={test}>{busy === 'test' ? words.testing : words.test}</Button>
        {view.configured && <Button variant="ghost" disabled={busy !== null} data-telegram-remove onClick={remove}>{words.remove}</Button>}
        {replacing && <Button variant="ghost" disabled={busy !== null} data-telegram-token-cancel onClick={() => { setReplacing(false); change({ token: '' }) }}>{common.cancel}</Button>}
      </div>
    </form>
  )
}

import { useState } from 'react'

import { TipSettingsSchema, type TipSettings } from '../../../shared/schemas/tip-settings.ts'
import { useErrorText, useWords } from '../../app/locale/useWords.ts'
import { useResource } from '../../app/useResource.ts'
import { Field, InfoHint, Speaker, TextInput } from '../../design/index.ts'
import { useDirty, useSettingsBlock } from '../settings/CategoryForm.tsx'
import settings from '../settings/Settings.module.css'
import { readTipSettings, saveTipSettings } from './api.ts'
import { TIPS_WORDS } from './locale/index.ts'

/**
 * **Settings → «ژورنال» → «نکته‌ها»** (MENTOR-1B, spec §4–§5, SMB7 item 2): «حداکثر نکته در روز», «فاصلهٔ تکرار», how
 * long the window stays, and whether the rotation speaks in it at all — through the category's one «ذخیره» (D-819). That last is
 * a voice's row since DESK-NOTIFY-1B (D-1137): its name as the row's text, the `Speaker` at its end (§150 row 11); the window
 * has no sound, so turning it on plays nothing.
 * This machine's file (`tips.json`), in no backup, and said so; no Telegram switch — tips reach no phone (scope-warden).
 */
export function TipSettingsBlock() {
  const words = useWords(TIPS_WORDS).settings
  const stored = useResource((signal) => readTipSettings(signal), [])
  if (stored.error !== null) return <p className={settings.error} role="alert">{words.loadError}</p>
  return stored.data === null ? null : <TipSettingsForm stored={stored.data} />
}

const BOUNDS = { max_per_day: [0, 5], repeat_gap_days: [1, 30], window_seconds: [5, 120] } as const
type NumberField = keyof typeof BOUNDS

const whole = (text: string): number => (/^\d{1,3}$/.test(text.trim()) ? Number(text.trim()) : -1)

/** The block's form over the stored settings — exported for `tips-render.test.ts`. */
export function TipSettingsForm({ stored }: { stored: TipSettings }) {
  const words = useWords(TIPS_WORDS).settings
  const errorText = useErrorText()
  const [texts, setTexts] = useState<Record<NumberField, string>>({
    max_per_day: String(stored.max_per_day), repeat_gap_days: String(stored.repeat_gap_days), window_seconds: String(stored.window_seconds),
  })
  const [desktop, setDesktop] = useState(stored.desktop)
  const read = TipSettingsSchema.safeParse({ max_per_day: whole(texts.max_per_day), repeat_gap_days: whole(texts.repeat_gap_days), window_seconds: whole(texts.window_seconds), desktop })
  const bad = (field: NumberField): boolean => !TipSettingsSchema.shape[field].safeParse(whole(texts[field])).success
  const { dirty, markSaved } = useDirty({ ...texts, desktop })

  useSettingsBlock('tips', {
    dirty,
    valid: read.success,
    save: async () => {
      if (!read.success) return { state: 'refused' }
      const sent = { ...texts, desktop }
      try {
        await saveTipSettings(read.data)
        markSaved(sent)
        return { state: 'saved' }
      } catch (cause: unknown) {
        return { state: 'failed', reason: errorText(cause, words.saveError) }
      }
    },
  })

  const number = (field: NumberField, label: string, hint?: string) => (
    <Field label={label} {...(hint === undefined ? {} : { hint })} {...(bad(field) ? { error: words.error(BOUNDS[field][0], BOUNDS[field][1]) } : {})}>
      {({ id, describedBy, invalid }) => (
        <TextInput id={id} aria-describedby={describedBy} invalid={invalid} dir="ltr" inputMode="numeric" value={texts[field]} data-tip-setting={field}
          onChange={(event) => { setTexts({ ...texts, [field]: event.target.value }) }} />
      )}
    </Field>
  )

  return (
    <section className={`${settings.section} ${settings.form}`} aria-label={words.title} data-tip-settings>
      <h3 className={settings.legend}>{words.title}</h3>
      {number('max_per_day', words.maxPerDay, words.maxPerDayHint)}
      {number('repeat_gap_days', words.repeatGap)}
      <div className={settings.voiceRow}>
        <span className={settings.tickRow}>
          <span className={settings.voiceName}>{words.desktop}</span>
          <InfoHint text={words.desktopHint} />
        </span>
        <Speaker on={desktop} label={words.desktop} hint={desktop ? words.desktopOn : words.desktopOff} voice="tips_desktop" onToggle={() => { setDesktop(!desktop) }} />
      </div>
      {number('window_seconds', words.windowSeconds)}
      <p className={settings.meta}>{words.machine}</p>
    </section>
  )
}

import { useState } from 'react'

import { RULE_IDS } from '../../../../shared/live-guard/facts.ts'
import { RepeatMinutesSchema, type TelegramPrefs } from '../../../../shared/schemas/telegram-prefs.ts'
import { useErrorText, useWords } from '../../../app/locale/useWords.ts'
import { useResource } from '../../../app/useResource.ts'
import { Field, TextInput } from '../../../design/index.ts'
import { useDirty, useSettingsBlock } from '../CategoryForm.tsx'
import { readTelegramPrefs, saveTelegramPrefs } from './api.ts'
import { TELEGRAM_RULES_WORDS } from './locale/index.ts'
import styles from '../Settings.module.css'

/**
 * **Which alerts go to Telegram, and how often** (FIELD-1C, owner's brief of 2026-10-18; D-584) — under Telegram's own
 * section. Every rule with its «ارسال به تلگرام» tick, and the minutes before the same alert may go again.
 *
 * Off is "never sent to Telegram" and nothing more: the alert is still stored, shown, toasted and pushed. Saved by its
 * own route, apart from the token form, so a change here never touches the secret — in Settings → «هشدارها», through
 * the category's «ذخیره», since UX-6B (D-819).
 */
export function TelegramRulesSection() {
  const words = useWords(TELEGRAM_RULES_WORDS)
  const prefs = useResource((signal) => readTelegramPrefs(signal), [])

  return (
    <section className={styles.section} aria-labelledby="telegram-rules-title" data-telegram-rules>
      <div className={styles.head}>
        <h2 className={styles.title} id="telegram-rules-title">{words.title}</h2>
      </div>
      <p className={styles.intro}>{words.intro}</p>
      {prefs.error !== null && <p className={styles.error} role="alert">{words.loadError}</p>}
      {prefs.data !== null && <RulesForm prefs={prefs.data} />}
    </section>
  )
}

function RulesForm({ prefs }: { prefs: TelegramPrefs }) {
  const words = useWords(TELEGRAM_RULES_WORDS)
  const [muted, setMuted] = useState<readonly string[]>(prefs.muted_rules)
  const [minutes, setMinutes] = useState(String(prefs.repeat_minutes))
  const errorText = useErrorText()
  const repeat = /^[0-9]{1,4}$/.test(minutes) ? RepeatMinutesSchema.safeParse(Number(minutes)) : null
  // Compared in the rules' own order, so ticking one off and on again is no edit.
  const { dirty, markSaved } = useDirty({ muted: RULE_IDS.filter((rule) => muted.includes(rule)), minutes })

  useSettingsBlock('telegram-rules', {
    dirty,
    valid: repeat?.success === true,
    save: async () => {
      if (repeat?.success !== true) return { state: 'refused' }
      try {
        const stored = await saveTelegramPrefs({ muted_rules: RULE_IDS.filter((rule) => muted.includes(rule)), repeat_minutes: repeat.data })
        setMuted(stored.muted_rules)
        setMinutes(String(stored.repeat_minutes))
        markSaved({ muted: RULE_IDS.filter((rule) => stored.muted_rules.includes(rule)), minutes: String(stored.repeat_minutes) })
        return { state: 'saved' }
      } catch (cause: unknown) {
        return { state: 'failed', reason: errorText(cause, words.saveError) }
      }
    },
  })

  return (
    <div className={styles.form} data-telegram-rules-form>
      <fieldset className={styles.rules}>
        <legend className={styles.meta}>{words.send}</legend>
        {RULE_IDS.map((rule) => (
          <label key={rule} className={styles.tick}>
            <input type="checkbox" checked={!muted.includes(rule)} data-telegram-rule={rule}
              onChange={(event) => {
                setMuted(event.target.checked ? muted.filter((one) => one !== rule) : [...muted, rule])
              }} />
            <span><bdi dir="ltr" className={styles.ruleId}>{rule}</bdi> {words.rules[rule]}</span>
          </label>
        ))}
      </fieldset>
      <Field label={words.repeat} hint={words.repeatHint} {...(repeat?.success === true ? {} : { error: words.repeatError })}>
        {({ id, describedBy, invalid }) => (
          <TextInput id={id} aria-describedby={describedBy} invalid={invalid} dir="ltr" inputMode="numeric" value={minutes} data-telegram-repeat
            onChange={(event) => {
              setMinutes(event.target.value.trim())
            }} />
        )}
      </Field>
    </div>
  )
}

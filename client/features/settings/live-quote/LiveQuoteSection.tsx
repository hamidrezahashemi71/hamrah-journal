import { useState } from 'react'

import { useWords } from '../../../app/locale/useWords.ts'
import { INTERVALS_MS, type IntervalMs } from '../../live-trade/livePoll.ts'
import { LIVE_TRADE_WORDS } from '../../live-trade/locale/index.ts'
import { readQuoteInterval, writeQuoteInterval } from '../../live-trade/quoteInterval.ts'
import { useDirty, useSettingsBlock } from '../CategoryForm.tsx'
import styles from '../Settings.module.css'

/**
 * **Settings → «ژورنال» → «قیمت لحظه‌ای»** (FIELD-1B, D-578): how often an open #trade card reads MetaTrader once he has
 * pressed «قیمت لحظه‌ای» on it — 30 s (the floor), 1, 2 or 5 minutes. Four choices, so four radios; a preference of
 * this browser (`quoteInterval.ts`), taken from the next press. Nothing is sent to the journal. Kept by the category's
 * «ذخیره» since UX-6B (D-819), like every other box of the pane.
 */
export function LiveQuoteSection() {
  const words = useWords(LIVE_TRADE_WORDS).settings
  const [interval, setInterval] = useState<IntervalMs>(() => readQuoteInterval())
  const { dirty, markSaved } = useDirty(interval)

  useSettingsBlock('live-quote', {
    dirty,
    valid: true,
    save: () => {
      // This browser's storage refused it: said as a failure, and the choice stays on screen.
      if (!writeQuoteInterval(interval)) return Promise.resolve({ state: 'failed', reason: '' })
      markSaved(interval)
      return Promise.resolve({ state: 'saved' })
    },
  })

  return (
    <section className={styles.section} aria-labelledby="live-quote-title" data-live-quote-settings>
      <div className={styles.head}>
        <h2 className={styles.title} id="live-quote-title">{words.title}</h2>
      </div>
      <p className={styles.intro}>{words.note}</p>
      <fieldset className={styles.levels}>
        <legend className={styles.meta}>{words.every}</legend>
        {INTERVALS_MS.map((choice) => (
          <label key={choice} className={styles.tick}>
            <input type="radio" name="live-quote-interval" checked={interval === choice} data-live-quote-interval={choice}
              onChange={() => { setInterval(choice) }} />
            <span>{words.choices[choice]}</span>
          </label>
        ))}
      </fieldset>
    </section>
  )
}

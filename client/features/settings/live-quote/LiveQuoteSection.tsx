import { useWords } from '../../../app/locale/useWords.ts'
import { INTERVALS_MS } from '../../live-trade/livePoll.ts'
import { LIVE_TRADE_WORDS } from '../../live-trade/locale/index.ts'
import { useQuoteInterval } from '../../live-trade/quoteInterval.ts'
import styles from '../Settings.module.css'

/**
 * **Settings → «قیمت لحظه‌ای»** (FIELD-1B, D-578): how often an open #trade card reads MetaTrader once he has pressed
 * «قیمت لحظه‌ای» on it — 30 s (the floor), 1, 2 or 5 minutes. Four choices, so four radios; a preference of this
 * browser (`quoteInterval.ts`), taken from the next press. Nothing is sent to the journal.
 */
export function LiveQuoteSection() {
  const words = useWords(LIVE_TRADE_WORDS).settings
  const [interval, choose] = useQuoteInterval()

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
              onChange={() => { choose(choice) }} />
            <span>{words.choices[choice]}</span>
          </label>
        ))}
      </fieldset>
    </section>
  )
}

import { useEffect } from 'react'

import { useWords } from '../../app/locale/useWords.ts'
import { Toolbar } from '../../design/index.ts'
import { AccountRulesSection } from '../day-rules/settings/AccountRulesSection.tsx'
import { AiSourcesSection } from './ai-sources/AiSourcesSection.tsx'
import { LiveQuoteSection } from './live-quote/LiveQuoteSection.tsx'
import { LocalClockSection } from '../local-clock/LocalClockSection.tsx'
import { SessionNotesSection } from '../sessions/settings/SessionNotesSection.tsx'
import { TagsSection } from '../tags/settings/TagsSection.tsx'
import { useSettingsLists } from './lists.ts'
import { SETTINGS_WORDS } from './locale/index.ts'
import { SetupsSection } from './setups/SetupsSection.tsx'
import { TelegramSection } from './telegram/TelegramSection.tsx'
import { TelegramRulesSection } from './telegram-rules/TelegramRulesSection.tsx'
import styles from './Settings.module.css'

/**
 * **The Settings page** (SET-1, migration 0029) — `#/settings`, the sidebar's item «تنظیمات». Two lists he keeps
 * himself — and, since 5L-D, Telegram's settings — both the journal's and not any one account's: the setups a `#trade` may name, and the AIs an `#analysis` or
 * a `#note` may name.
 *
 * This reverses D-450's "a code registry, no table and no settings screen" for those two lists only (owner's ruling,
 * 2026-10-12, D-505). Mistake tags stay in code, and nothing here is a statistic.
 *
 * The page holds no list of its own: both sections read the lists the shell already read for every other screen
 * (`lists.ts`) and ask for them again after each change, so a card's select never disagrees with this page.
 *
 * **And once on arriving**, because each row's count of the cards that name it is what the page decides by — whether
 * an edit is a new version, whether a source may be deleted — and a card saved since the shell first read the lists
 * would not be in it. The server decides again on every save; this is so the page says the same before he presses.
 */
export function SettingsPage() {
  const words = useWords(SETTINGS_WORDS)
  const { reload } = useSettingsLists()
  useEffect(() => { reload() }, [reload])

  return (
    <div className={styles.page}>
      <Toolbar title={words.title} />
      <div className={styles.body}>
        <SetupsSection />
        <AiSourcesSection />
        {/* GREEN-2: one account's day rules — the most trades, the moods that end the day, the balance during it. */}
        <AccountRulesSection />
        {/* FIELD-1D: his own tags — an account's, unlike the two lists above; the section picks which account. */}
        <TagsSection />
        {/* 5L-D part C: the third alert transport — the journal's own, not any one account's. */}
        <TelegramSection />
        {/* FIELD-1C: which rules go to Telegram, and the minutes before the same alert goes again — journal rows. */}
        <TelegramRulesSection />
        {/* FIELD-3: his note on each trading session, the session line's tooltip beside the day — journal rows. */}
        <SessionNotesSection />
        {/* FIELD-1B: how often an open #trade card reads the price once pressed — this browser's, not the journal's. */}
        <LiveQuoteSection />
        {/* WRAP-3-LIVE item 2: his clock beside the broker's — this browser's, not the journal's. */}
        <LocalClockSection />
      </div>
    </div>
  )
}

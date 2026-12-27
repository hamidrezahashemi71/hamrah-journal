import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../app/locale/isolate.ts'
import type { AreaId } from '../../../../shared/modules/registry.ts'

/**
 * Settings → «افزونه‌ها» (MOD-1, D-1058) — `FARSI_COPY_REVIEW.md` §140, APPROVED by the owner 2026-11-21 (Q1 the
 * English is "Add-ons" wherever the interface names the category and the list; the code's own word stays "module").
 * English is the source (O4). Hosts, versions and logins are figures: isolated left to right. An area's name says what
 * it is, never his method's words.
 */
const en = {
  /** The block's name, for the table and the search box. */
  title: 'Add-ons',
  /** §173 row 5 (SCAN-1, APPROVED 2026-12-15 15:10) — replaced §140's "none can be switched off yet" with the first module. */
  intro: 'Every part of the app: what it contacts outside this computer, the program it needs, and the version the journal sees. Market snapshot is switched on per account in Settings → Account; every other part is part of the core.',
  /** §188 (SCAN-2, PROPOSED): the title of the snapshot module's other settings block — here, so Settings' search finds it and reaches no module. */
  planDoors: 'Plans from the chat',
  columns: { area: 'Part', contacts: 'Contacts', needs: 'Needs', seen: 'Version seen' },
  /** Contacts, for a part that reaches no host. */
  nothing: 'Nothing outside this computer',
  /** A line under a part's contacts, where there is more to say than the host. */
  notes: {
    /** Sent through the proxy he set in «اتصال‌ها». */
    telegram: 'Through your proxy, if one is set.',
    /** The recorder's queue becomes a phone push. */
    risk: 'Its alerts reach your phone through MetaTrader’s own push (the recorder).',
  },
  /** Needs, for a part that needs no program outside the journal. */
  none: 'None',
  /** An artifact's least version the journal checks. */
  minimum: (version: string): ReactNode => sentence(ltr(version), ' or later'),
  seen: {
    /** The executor's heartbeat, for the page's account's login. */
    version: (version: string, login: string): ReactNode => ltr(`${version} · ${login}`),
    notRunning: (login: string): ReactNode => sentence('not running in MetaTrader on ', ltr(login)),
    noLogin: 'this account has no MetaTrader login',
    noAccount: 'no account',
    reading: 'Reading…',
    failed: 'could not be read',
    /** The recorder's heartbeat and HamrahPrep's files carry no version. */
    reportsNone: 'reports no version',
    /** The connector says its version on /health; the journal does not read it. */
    notRead: 'not read by the journal',
  },
  areas: {
    journal: { name: 'Journal' },
    stats: { name: 'Statistics' },
    risk: { name: 'Risk rules and the live guard' },
    metatrader: { name: 'Reading MetaTrader' },
    backup: { name: 'Backup and export' },
    settings: { name: 'Settings, themes and language' },
    reminders: { name: 'Reminders, waiting list, price alerts' },
    executor: { name: 'Plan executor' },
    'chart-lines': { name: 'Plan lines on the chart' },
    prep: { name: 'Market prep' },
    signals: { name: 'Shadow signals' },
    ai: { name: 'Conversation (AI)' },
    telegram: { name: 'Telegram' },
    mentor: { name: 'Mentor' },
    sim: { name: 'Simulator' },
    breakouts: { name: 'Breakouts' },
    scan: { name: 'Market snapshot' },
    'lang-fa': { name: 'Farsi' },
  } satisfies Readonly<Record<AreaId, { readonly name: string }>>,
}

export default en

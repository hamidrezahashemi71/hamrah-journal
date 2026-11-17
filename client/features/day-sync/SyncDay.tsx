import { useState } from 'react'

import type { Account } from '../../../shared/schemas/account.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { BelowBar, IconButton } from '../../design/index.ts'
import { DAY_SYNC_WORDS } from './locale/index.ts'
import { SyncPanel } from './SyncPanel.tsx'

/**
 * **"Sync this day with MetaTrader"** (day 23A-2, HAMRAH_DAY_SYNC_SPEC §2–§3) — the control in the day's bar, and
 * the preview it opens: the shared panel (`SyncPanel`), on the tab alone.
 */
interface SyncDayProps {
  account: Account
  /** The tab he is on: the only day the sync reads for and writes to (§2). */
  day: string
  /** Cards were written: the day re-reads. */
  onSynced: () => void
  /** The account was linked from the panel's one-time question (D-244): the page re-reads the account. */
  onBound: () => void
}

export function SyncDay({ account, day, onSynced, onBound }: SyncDayProps) {
  const words = useWords(DAY_SYNC_WORDS)
  const [open, setOpen] = useState(false)
  return (
    <>
      {/* An icon since UX-10A item 3 (D-1015), named by the words it had. */}
      <IconButton icon="sync" label={words.open} data-day-sync onClick={() => { setOpen(true) }} />
      {open && (
        <BelowBar>
          <SyncPanel account={account} scope={{ over: 'day', day }} onSynced={onSynced} onBound={onBound} onClose={() => { setOpen(false) }} />
        </BelowBar>
      )}
    </>
  )
}

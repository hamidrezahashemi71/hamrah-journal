import { useState } from 'react'

import type { Account } from '../../../shared/schemas/account.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { BelowBar, Button } from '../../design/index.ts'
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
  /** Cards were written: the day re-reads, and so does the fill panel beside this one. */
  onSynced: () => void
}

export function SyncDay({ account, day, onSynced }: SyncDayProps) {
  const words = useWords(DAY_SYNC_WORDS)
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button variant="ghost" size="sm" data-day-sync onClick={() => { setOpen(true) }}>
        {words.open}
      </Button>
      {open && (
        <BelowBar>
          <SyncPanel account={account} scope={{ over: 'day', day }} onSynced={onSynced} onClose={() => { setOpen(false) }} />
        </BelowBar>
      )}
    </>
  )
}

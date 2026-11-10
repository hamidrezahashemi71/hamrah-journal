import { useState } from 'react'

import type { PrepCardView } from '../../../shared/prep/view.ts'
import type { Instrument } from '../../../shared/schemas/instrument.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Button, useToast } from '../../design/index.ts'
import type { CardSeed } from '../cards/kinds/types.ts'
import { confirmPrep } from './api.ts'
import { PREP_WORDS } from './locale/index.ts'
import { clockOf, crossLine, recordLine, sideLine } from './panel.ts'
import { PrepLevels } from './PrepLevels.tsx'
import styles from './PrepPanel.module.css'

/**
 * **Under the prep card «پرپ خودکار 09:30»** (PREP-1, D-940 … D-942): SIG-A's row of record beside the indicator's
 * reading, the warning when they differ, the four levels a plan may be built on — one «ساخت #plan» each, its side said
 * on it (R2) — and «تأیید پرپ», the day's routine row's since SMB7-C (S2). Compact rows (UX rule 9), tokens only
 * (DS-1); MM and RN are in the card's text as targets and magnets, never a button. The levels are `PrepLevels`, which
 * «آیین پیش‌بازار» reuses.
 */
export function PrepPanel({ cardId, accountId, view, instruments, onPlan }: {
  cardId: string
  accountId: string
  view: PrepCardView
  instruments: readonly Instrument[]
  onPlan: ((seed: CardSeed) => void) | undefined
}) {
  const words = useWords(PREP_WORDS)
  const say = useToast()
  const [saving, setSaving] = useState(false)
  const warning = crossLine(view, words)

  async function confirm(): Promise<void> {
    setSaving(true)
    try {
      await confirmPrep(view.run_id, accountId)
      say({ key: 'prep-confirm', tone: 'success', text: words.saved })
    } catch {
      say({ key: 'prep-confirm', tone: 'error', text: words.failed })
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className={styles.panel} data-prep-panel={view.run_id}>
      <p className={styles.line} dir="auto" data-prep-record>{recordLine(view, words)}</p>
      {warning === null ? null : <p className={styles.warning} dir="auto" role="status" data-prep-differ>⚠ {warning}</p>}
      <p className={styles.quiet} dir="auto">{sideLine(view, words)}</p>
      <PrepLevels cardId={cardId} accountId={accountId} view={view} instruments={instruments} onPlan={onPlan} />
      <div className={styles.footer}>
        {view.confirmed_at === null
          ? <Button size="sm" variant="secondary" disabled={saving} onClick={() => void confirm()} data-prep-confirm>{saving ? words.confirming : words.confirm}</Button>
          : <span className={styles.quiet} dir="auto">{words.confirmed(clockOf(view.confirmed_at))}</span>}
      </div>
    </div>
  )
}

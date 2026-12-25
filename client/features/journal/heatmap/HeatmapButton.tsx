import { useState } from 'react'

import { navigate } from '../../../app/useRoute.ts'
import { useWords } from '../../../app/locale/useWords.ts'
import { IconButton } from '../../../design/index.ts'
import { monthOf } from '../month.ts'
import { HeatmapDialog } from './HeatmapDialog.tsx'
import { HEATMAP_WORDS } from './locale/index.ts'

/**
 * **The way in to «نقشهٔ عملکرد»** (HEATMAP-1, D-1233; his words: "opened with one click above this calendar") — one icon
 * at the month's row. `accountId` null: the account has not loaded, or the simulator hides the date, where the month's own
 * arrows are shut too. `money` is the header's eye as it stands (`MonthHeader`), never read a second time here.
 */
export function HeatmapButton({ accountId, day, money }: { accountId: string | null; day: string; money: 'shown' | 'hidden' }) {
  const words = useWords(HEATMAP_WORDS)
  const [open, setOpen] = useState(false)
  return (
    <>
      <IconButton icon="dayGrid" label={words.title} disabled={accountId === null} onClick={() => { setOpen(true) }} data-heatmap-open />
      {open && accountId !== null && (
        <HeatmapDialog
          accountId={accountId}
          day={day}
          money={money}
          onClose={() => { setOpen(false) }}
          onPick={(picked) => {
            setOpen(false)
            navigate({ name: 'month', accountId, month: monthOf(picked), day: picked })
          }}
        />
      )}
    </>
  )
}

import { useState } from 'react'

import { useWords } from '../../app/locale/useWords.ts'
import { Button } from '../../design/index.ts'
import { PLAY_BULK_WORDS } from './locale/index.ts'
import { PlayBulkDialog } from './PlayBulkDialog.tsx'
import { useBulkUndo } from './useBulkUndo.tsx'

/**
 * **«تغییر گروهی پلی…»** (SETUP-BULK-1, D-1190) — the one press, beside the heading of «آمار»'s per-play table: the account is the
 * page's, and the split it makes is in sight the moment the dialog closes. The undo is held here and not in the dialog, so the
 * toast's «واگرد» works once the dialog is gone.
 */
export function BulkPlayPress({ accountId }: { readonly accountId: string }) {
  const words = useWords(PLAY_BULK_WORDS)
  const [open, setOpen] = useState(false)
  const takeBack = useBulkUndo(accountId)
  return (
    <>
      <Button variant="ghost" size="sm" data-play-bulk="open" onClick={() => { setOpen(true) }}>{words.open}</Button>
      {open && <PlayBulkDialog accountId={accountId} takeBack={takeBack} onClose={() => { setOpen(false) }} />}
    </>
  )
}

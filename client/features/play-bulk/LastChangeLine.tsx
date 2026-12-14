import { useState } from 'react'

import type { LastBulk } from '../../../shared/schemas/play-bulk.ts'
import type { Setup } from '../../../shared/schemas/setup.ts'
import { localDateTime } from '../../../shared/time.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Button } from '../../design/index.ts'
import { codeList } from './codeList.ts'
import { PLAY_BULK_WORDS } from './locale/index.ts'
import styles from './PlayBulk.module.css'
import { playNode } from './playName.ts'
import { undoHeldBy } from './rows.ts'
import type { TakeBack } from './useBulkUndo.tsx'

/**
 * **The account's last bulk change, atop the dialog each time it opens** (SETUP-BULK-1, D-1190; ruled 2026-12-02 11:16) — when, how
 * many, to which play, and «واگرد» for as long as it is still the last. Held back, it says by which cards in place of the press;
 * taken back, it says that.
 */
export function LastChangeLine({ last, setups, takeBack }: { readonly last: LastBulk; readonly setups: readonly Setup[]; readonly takeBack: TakeBack }) {
  const words = useWords(PLAY_BULK_WORDS)
  const [busy, setBusy] = useState(false)
  const held = undoHeldBy(last.refused)
  const press = async (): Promise<void> => {
    setBusy(true)
    await takeBack(last.batch_id)
    setBusy(false)
  }
  if (last.undone) return <p className={styles.quiet} data-play-bulk="last" data-last="undone">{words.undone(last.cards)}</p>
  return (
    <div className={styles.last} data-play-bulk="last" data-last={held.length > 0 ? 'held' : 'open'}>
      <p className={styles.quiet}>
        {words.last(localDateTime(last.at), last.cards, playNode(setups, last.setup_id))}{' '}
        {held.length === 0 && <Button variant="ghost" size="line" disabled={busy} data-play-bulk="undo" onClick={() => { void press() }}>{words.undo}</Button>}
      </p>
      {held.map(({ why, refs }) => <p key={why} className={styles.quiet} data-undo-held={why}>{words.held[why](codeList(refs))}</p>)}
    </div>
  )
}

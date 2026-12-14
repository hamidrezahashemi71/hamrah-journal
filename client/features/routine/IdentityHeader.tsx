import { useWords } from '../../app/locale/useWords.ts'
import { useResource } from '../../app/useResource.ts'
import { readGuardSettings } from '../live-guard/api.ts'
import { readChallenge } from './api.ts'
import { challengeLine } from './lines.ts'
import { ROUTINE_WORDS } from './locale/index.ts'
import styles from './Routine.module.css'

/**
 * **Atop «آمار»: his identity sentence, and the one-setup challenge's line** (SMB7-C, S6, S7; the owner's rulings R3, R4)
 * — quiet, above the range. An empty sentence is the invitation to write it, never a block; the challenge says nothing
 * while it is off. Both are reads: nothing here writes, and a failed read draws nothing — the page is about the figures.
 */
export function IdentityHeader({ accountId }: { accountId: string }) {
  const words = useWords(ROUTINE_WORDS)
  const settings = useResource((signal) => readGuardSettings(accountId, signal), [accountId])
  const challenge = useResource((signal) => readChallenge(accountId, signal), [accountId], { refetch: 'on-day-change' }) // a play changed below moves it
  if (settings.data === null) return null
  const identity = settings.data.identity_text
  const line = challenge.data === null ? null : challengeLine(challenge.data, words)
  return (
    <div className={styles.header} data-stats-identity={identity === null ? 'missing' : 'set'}>
      {identity === null ? <p className={styles.faint}>{words.identityMissing}</p> : <p className={styles.identity} dir="auto">{words.stats.identity(identity)}</p>}
      {line === null ? null : <p className={styles.quiet} data-stats-challenge>{line}</p>}
    </div>
  )
}

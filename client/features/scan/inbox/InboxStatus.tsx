import type { InboxView } from '../../../../shared/scan/inbox.ts'
import { useWords } from '../../../app/locale/useWords.ts'
import { settingsBlockStyles as settings } from '../../settings/index.ts'
import { SCAN_WORDS } from '../locale/index.ts'
import styles from '../Scan.module.css'
import { useInbox } from './useInbox.ts'

/** **Under the folder's switch while it is on: what became of today's files** (SCAN-2, D-1271; the plan's §3B.5). */
export function InboxStatus({ accountId, folder, login }: { readonly accountId: string; readonly folder: string; readonly login: string | null }) {
  const { data } = useInbox(accountId)
  return data === null ? null : <InboxLines view={data} folder={folder} login={login} />
}

/** Its lines, no read of their own (D-034). With no login no file can be this account's, and that is all there is to say. */
export function InboxLines({ view, folder, login }: { readonly view: InboxView; readonly folder: string; readonly login: string | null }) {
  const words = useWords(SCAN_WORDS).inbox
  if (!view.on) return null
  const line = (at: string, text: React.ReactNode) => <p className={`${settings.tickHint} ${styles.line}`} data-inbox={at}>{text}</p>
  if (login === null) return line('no-login', words.noLogin)
  return (
    <>
      {view.too_full && line('too-full', words.tooFull)}
      {!view.clock ? line('no-clock', words.noClock) : line('counts', words.counts(folder, String(view.counts.ready), String(view.counts.taken), String(view.counts.refused)))}
      {view.refused !== null && line('refused', words.newest(view.refused.file_name, view.refused.refusal))}
    </>
  )
}

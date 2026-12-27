import { useId, useRef, useState, type ReactNode } from 'react'

import type { DoorId, PlanDoorsView } from '../../../../shared/scan/doors.ts'
import type { Account } from '../../../../shared/schemas/account.ts'
import { useErrorText, useWords } from '../../../app/locale/useWords.ts'
import { useResource } from '../../../app/useResource.ts'
import { useToast } from '../../../design/index.ts'
import { MODULES_WORDS } from '../../modules/index.ts'
import { settingsBlockStyles as settings } from '../../settings/index.ts'
import { InboxStatus } from '../inbox/InboxStatus.tsx'
import { SCAN_WORDS } from '../locale/index.ts'
import styles from '../Scan.module.css'
import { pressPlanDoor, readPlanDoors, type DoorRefusal } from './api.ts'
import { doorPressFor } from './press.ts'

/**
 * **Settings → «حساب» → «پلن از چت»** (SCAN-2, D-1263) — one account's two doors for a plan written outside the journal, both
 * OFF by default: «چسباندن پلن» and «پوشهٔ پلن آماده», each a tick with the line he consents to under it. `ScanBlock.tsx`'s
 * rules for each: applied as pressed, **the press is the consent**, a refused one says why and reads the switches again.
 * Drawn only in his journal's window (`registry.ts`).
 */
export function PlanDoorsBlock({ account }: { readonly account: Pick<Account, 'id'> | null }) {
  return account === null ? null : <Doors key={account.id} accountId={account.id} />
}

/** What a refused press left to say: only the folder's door has a folder to refuse for. */
export type DoorSaid = 'FOLDER' | 'NO_FOLDER'

function Doors({ accountId }: { accountId: string }) {
  const words = useWords(SCAN_WORDS)
  const stored = useResource((signal) => readPlanDoors(accountId, signal), [accountId])
  const [pressed, setPressed] = useState<PlanDoorsView | null>(null)
  const [said, setSaid] = useState<DoorSaid | null>(null)
  // One write at a time, of either door: a second press while the first is out would be decided on an old answer.
  const writing = useRef(false)
  const say = useToast()
  const errorText = useErrorText()
  if (stored.error !== null) return <p className={settings.error} role="alert">{words.loadError}</p>
  const view = pressed ?? stored.data
  if (view === null) return null

  const refused = (why: DoorRefusal): void => {
    setPressed(null)
    setSaid(why === 'CONSENT_VERSION' ? null : why)
    stored.reload()
    // A line on this screen older than the journal's: the approved save error — a reload shows the new one.
    if (why === 'CONSENT_VERSION') say({ key: 'plan-doors-save', tone: 'error', text: words.saveError })
  }

  const press = async (door: DoorId): Promise<void> => {
    const sent = doorPressFor(view, door)
    if (sent === null || writing.current) return
    writing.current = true
    try {
      const answer = await pressPlanDoor(accountId, sent)
      if (answer.state === 'refused') refused(answer.refused)
      else {
        setPressed(answer.view)
        setSaid(null)
      }
    } catch (cause: unknown) {
      say({ key: 'plan-doors-save', tone: 'error', text: errorText(cause, words.saveError) })
    } finally {
      writing.current = false
    }
  }

  return (
    <PlanDoors view={view} said={said} onPress={(door) => { void press(door) }}>
      {view.enabled.files && view.folder !== null && <InboxStatus accountId={accountId} folder={view.folder} login={view.login} />}
    </PlanDoors>
  )
}

/** The two switches themselves — no read of their own, so a static render holds every state (D-034). */
export function PlanDoors({ view, said, onPress, children }: { readonly view: PlanDoorsView; readonly said: DoorSaid | null; readonly onPress: (door: DoorId) => void; readonly children?: ReactNode }) {
  const words = useWords(SCAN_WORDS).doors
  const title = useWords(MODULES_WORDS).planDoors
  const lineId = useId()
  const { folder } = view
  // With no folder, the line already is NO_FOLDER's sentence: never twice.
  const why = said === 'NO_FOLDER' && folder === null ? null : said
  const alert = why === null ? null : <p className={settings.error} role="alert" data-plan-door-refused={why}>{words.refused[why]}</p>
  return (
    <fieldset className={`${settings.section} ${settings.form}`} data-plan-doors>
      <legend className={settings.legend}>{title}</legend>
      <label className={settings.tick}>
        <input type="checkbox" checked={view.enabled.pastes} aria-describedby={`${lineId}-pastes`} data-plan-door="pastes" onChange={() => { onPress('pastes') }} />
        <span>{words.paste}</span>
      </label>
      <p className={settings.tickHint} id={`${lineId}-pastes`} data-plan-door-line="pastes">{words.pasteLine()}</p>
      <label className={settings.tick}>
        <input type="checkbox" checked={view.enabled.files} disabled={!view.enabled.files && folder === null} aria-describedby={`${lineId}-files`}
          data-plan-door="files" onChange={() => { onPress('files') }} />
        <span>{words.files}</span>
      </label>
      {folder === null
        ? <p className={settings.tickHint} id={`${lineId}-files`} data-plan-door-no-folder>{words.refused.NO_FOLDER}</p>
        : <p className={`${settings.tickHint} ${styles.line}`} id={`${lineId}-files`} data-plan-door-line="files">{words.filesLine(folder)}</p>}
      {children}{/* what became of today's files, while the folder's door is open (D-1271) */}
      {alert}
    </fieldset>
  )
}

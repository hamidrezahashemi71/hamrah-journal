import { useId, useRef, useState } from 'react'

import type { Account } from '../../../shared/schemas/account.ts'
import type { ScanSwitchView } from '../../../shared/scan/switch.ts'
import { useErrorText, useWords } from '../../app/locale/useWords.ts'
import { useResource } from '../../app/useResource.ts'
import { useToast } from '../../design/index.ts'
import { MODULES_WORDS } from '../modules/index.ts'
import { settingsBlockStyles as settings } from '../settings/index.ts'
import { pressScanSwitch, readScanSwitch } from './api.ts'
import { SCAN_WORDS } from './locale/index.ts'
import { afterPress, pressFor, type Said } from './press.ts'
import styles from './Scan.module.css'

/**
 * **Settings → «حساب» → «تصویر بازار»** (SCAN-1 commit 5, D-1195; the plan's §7) — one account's switch of the market snapshot,
 * OFF by default: a tick with its name, and under it the line he consents to, naming the folder. Applied as pressed
 * (`instant`), outside the category's «ذخیره»: **the press is the consent**, recorded by the journal at its own moment, with
 * the line's version and the folder shown (`press.ts`). Drawn only in his journal's window (`registry.ts`). A refused press
 * says why under the switch and reads it again; a write that did not arrive is the approved error toast, the box as it was.
 */
export function ScanBlock({ account }: { readonly account: Pick<Account, 'id'> | null }) {
  return account === null ? null : <Scan key={account.id} accountId={account.id} />
}

function Scan({ accountId }: { accountId: string }) {
  const words = useWords(SCAN_WORDS)
  const stored = useResource((signal) => readScanSwitch(accountId, signal), [accountId])
  const [pressed, setPressed] = useState<ScanSwitchView | null>(null)
  const [said, setSaid] = useState<Said | null>(null)
  // One write at a time: a second press while the first is out would send the same value again, not its opposite.
  const writing = useRef(false)
  const say = useToast()
  const errorText = useErrorText()
  if (stored.error !== null) return <p className={settings.error} role="alert">{words.loadError}</p>
  const view = pressed ?? stored.data
  if (view === null) return null

  const press = async (): Promise<void> => {
    const sent = pressFor(view)
    if (sent === null || writing.current) return
    writing.current = true
    try {
      const after = afterPress(await pressScanSwitch(accountId, sent))
      setPressed(after.view)
      setSaid(after.said)
      if (after.view === null) stored.reload()
      if (after.failed) say({ key: 'scan-save', tone: 'error', text: words.saveError })
    } catch (cause: unknown) {
      say({ key: 'scan-save', tone: 'error', text: errorText(cause, words.saveError) })
    } finally {
      writing.current = false
    }
  }

  return <ScanSwitch view={view} said={said} onPress={() => { void press() }} />
}

/**
 * The switch itself — no read of its own, so a static render holds every state (D-034). The box is ticked by the journal's
 * `enabled` alone; with no folder to write to, the line is the sentence that says so and the box cannot be ticked.
 */
export function ScanSwitch({ view, said, onPress }: { readonly view: ScanSwitchView; readonly said: Said | null; readonly onPress: () => void }) {
  const words = useWords(SCAN_WORDS)
  const title = useWords(MODULES_WORDS).areas.scan.name
  const lineId = useId()
  const folder = view.folder
  // With no folder, the state already says NO_FOLDER's sentence: never twice.
  const alert = said === 'NO_FOLDER' && folder === null ? null : said
  return (
    <fieldset className={`${settings.section} ${settings.form}`} data-scan>
      <legend className={settings.legend}>{title}</legend>
      <label className={settings.tick}>
        <input type="checkbox" checked={view.enabled} disabled={!view.enabled && folder === null} aria-describedby={lineId}
          data-scan-switch onChange={onPress} />
        <span>{words.switch}</span>
      </label>
      {folder === null
        ? <p className={settings.tickHint} id={lineId} data-scan-no-folder>{words.refused.NO_FOLDER}</p>
        : <p className={`${settings.tickHint} ${styles.line}`} id={lineId} data-scan-line>{words.line(folder)}</p>}
      {alert !== null && <p className={settings.error} role="alert" data-scan-refused={alert}>{words.refused[alert]}</p>}
    </fieldset>
  )
}

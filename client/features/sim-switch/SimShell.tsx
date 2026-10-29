import { use, useEffect, useRef, useState } from 'react'

import { LanguageContext, useWords } from '../../app/locale/useWords.ts'
import { navigate } from '../../app/useRoute.ts'
import { Button } from '../../design/index.ts'
import { SIM_WORDS } from '../sim/locale/index.ts'
import { jalaliDayLabel } from '../journal/jalali.ts'
import { DayPicker } from './DayPicker.tsx'
import { ModeSwitch } from './ModeSwitch.tsx'
import { SIM_SWITCH_WORDS } from './locale/index.ts'
import { useSimEngine } from './useSimEngine.ts'
import styles from './SimShell.module.css'

/**
 * **The simulator, inside his journal's window** (SIM-3 item 1, D-750): a band in the practice colour — its name, the
 * switch back, its settings — over the simulator's own journal, framed. His journal's pages are not rendered behind it,
 * so nothing of his reacts to a key pressed here.
 *
 * - **The frame is the SIM journal's page**, served by its own process on its own port, writing its own data root; this
 *   window only shows it. It is framed only once the server has seen it answer as the SIM journal on its root.
 * - **His language and theme go with it** on the frame's address (`framedPreferences.ts`): the frame is another origin,
 *   with its own storage.
 * - **The keys reach it**: the frame is given focus when it loads.
 * - **Its settings are in Settings → «شبیه‌ساز»** (UX-6B, D-820), their one home: «تنظیمات» on the band goes there (back to
 *   his journal's view), and a missing bar file says so on the band with the same way there — never a terminal.
 */
export function SimShell() {
  const words = useWords(SIM_SWITCH_WORDS)
  const engine = useSimEngine()
  const language = use(LanguageContext)
  const frame = useRef<HTMLIFrameElement>(null)
  const [pickerOpen, setPickerOpen] = useState(false)
  // The tab says which journal is on screen (SIM-1's «همراه — شبیه‌ساز»); his journal's own says its name again when it returns.
  const windowTitle = useWords(SIM_WORDS).windowTitle
  useEffect(() => { document.title = windowTitle }, [windowTitle])
  if (engine === null) return null
  const { status } = engine
  const page = status?.page_url ?? null
  const theme = document.documentElement.dataset.theme ?? 'dark'
  // The bar file is set in Settings → «شبیه‌ساز», its one home (UX-6B, D-820): the band says it is missing and links there.
  const barsMissing = status !== null && !status.bars_found
  const openSettings = (): void => {
    engine.enter('work')
    navigate({ name: 'settings', category: 'sim', accountId: null })
  }

  return (
    <div className={styles.shell} data-sim-shell data-state={status?.state ?? 'unknown'}>
      <header className={styles.band}>
        <span className={styles.title}>{words.title}</span>
        <ModeSwitch />
        {status === null ? null : (
          <span className={styles.day} data-sim-band-day={status.day ?? ''} dir="auto">
            {status.day === null ? words.day.hidden : <><span dir="ltr">{status.day}</span> · {jalaliDayLabel(status.day)}</>}
          </span>
        )}
        <Button size="sm" variant="ghost" aria-expanded={pickerOpen} data-sim-day-toggle onClick={() => { setPickerOpen(!pickerOpen) }}>
          {words.day.open}
        </Button>
        <Button size="sm" variant="ghost" data-sim-settings-link onClick={openSettings}>
          {words.settings}
        </Button>
      </header>
      {pickerOpen ? <DayPicker onPicked={() => { setPickerOpen(false) }} /> : null}
      {barsMissing ? (
        <p className={styles.said} role="alert" data-sim-bars-missing>
          {words.form.barsMissing}{' '}
          <Button size="sm" variant="secondary" onClick={openSettings}>{words.settings}</Button>
        </p>
      ) : null}
      {engine.unreachable ? <p className={styles.said} role="alert">{words.unreachable}</p> : null}
      {page !== null ? (
        <iframe
          ref={frame} className={styles.frame} title={words.frameTitle} data-sim-frame
          src={`${page}/?lang=${language}&theme=${theme}`}
          onLoad={() => { frame.current?.contentWindow?.focus() }}
        />
      ) : status?.state === 'refused' ? (
        <div className={styles.said} role="alert" data-sim-refused>
          <p>{words.refused}</p>
          <ul>{status.refusals.map((line) => <li key={line} dir="auto">{line}</li>)}</ul>
          <Button size="sm" onClick={engine.start}>{words.retry}</Button>{' '}
          <Button size="sm" variant="ghost" onClick={openSettings}>{words.settings}</Button>
        </div>
      ) : status?.state === 'stopped' ? (
        <div className={styles.said}>
          <p>{words.stopped}</p>
          <Button size="sm" variant="primary" onClick={engine.start}>{words.start}</Button>
        </div>
      ) : (
        <p className={styles.said} role="status">{words.starting}</p>
      )}
    </div>
  )
}

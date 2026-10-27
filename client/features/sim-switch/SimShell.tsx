import { use, useEffect, useRef, useState } from 'react'

import { LanguageContext, useWords } from '../../app/locale/useWords.ts'
import { Button } from '../../design/index.ts'
import { SIM_WORDS } from '../sim/locale/index.ts'
import { jalaliDayLabel } from '../journal/jalali.ts'
import { DayPicker } from './DayPicker.tsx'
import { ModeSwitch } from './ModeSwitch.tsx'
import { SimSettings } from './SimSettings.tsx'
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
 * - **Settings work while the engine is off or refused** — a missing bar file is fixed here, not in a terminal.
 */
export function SimShell() {
  const words = useWords(SIM_SWITCH_WORDS)
  const engine = useSimEngine()
  const language = use(LanguageContext)
  const frame = useRef<HTMLIFrameElement>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [pickerOpen, setPickerOpen] = useState(false)
  // The tab says which journal is on screen (SIM-1's «همراه — شبیه‌ساز»); his journal's own says its name again when it returns.
  const windowTitle = useWords(SIM_WORDS).windowTitle
  useEffect(() => { document.title = windowTitle }, [windowTitle])
  if (engine === null) return null
  const { status } = engine
  const page = status?.page_url ?? null
  const theme = document.documentElement.dataset.theme ?? 'dark'
  const showSettings = settingsOpen || status?.state === 'refused' || (status !== null && !status.bars_found)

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
        <Button size="sm" variant="ghost" aria-expanded={showSettings} data-sim-settings-toggle onClick={() => { setSettingsOpen(!settingsOpen) }}>
          {words.settings}
        </Button>
      </header>
      {pickerOpen ? <DayPicker onPicked={() => { setPickerOpen(false) }} /> : null}
      {showSettings ? <SimSettings key={status === null ? 'none' : 'read'} onClose={() => { setSettingsOpen(false) }} /> : null}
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
          <Button size="sm" onClick={engine.start}>{words.retry}</Button>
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

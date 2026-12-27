import { useState } from 'react'

import { brokerClockOf } from '../../../../shared/plan-cancel.ts'
import type { InboxReady } from '../../../../shared/scan/inbox.ts'
import type { BlockFacts } from '../../../../shared/scan/plan-block-seed.ts'
import type { Setup } from '../../../../shared/schemas/setup.ts'
import { useErrorText, useWords } from '../../../app/locale/useWords.ts'
import { Button, useToast } from '../../../design/index.ts'
import type { CardRow, CardSeed } from '../../cards/index.ts'
import { playChoices } from '../../plays/index.ts'
import { SCAN_WORDS } from '../locale/index.ts'
import { setAside } from './api.ts'
import styles from './ReadyRows.module.css'
import { readyAnswer } from './readyAnswer.ts'
import { useInbox } from './useInbox.ts'

export interface ReadyRowsProps {
  readonly accountId: string
  readonly day: string
  readonly setups: readonly Setup[]
  readonly facts: BlockFacts
  /** Why no new plan is made now; null when one may be. */
  readonly paused: string | null
  readonly Row: CardRow
  /** «باز کردن در فرم»: the main plan form, as a paste opens it. */
  readonly onForm: (seed: CardSeed) => void
}

/** **«پلن آماده از چت»** (SCAN-2, D-1271; the plan's §3B.4) — the newest three ready files of the broker's today, one row each; the others counted. Nothing at all while there is none. */
export function ReadyRows(props: ReadyRowsProps) {
  const { data, reload } = useInbox(props.accountId)
  const words = useWords(SCAN_WORDS).inbox
  if (data === null || data.ready.length === 0) return null
  return (
    <section className={styles.rows} aria-label={words.title} data-ready-rows>
      {/* By its text too: a file written again is another plan. */}
      {data.ready.map((file) => <ReadyFile key={`${file.file_name}\n${file.text}`} {...props} file={file} onAside={reload} />)}
      {data.more > 0 && <p className={styles.more} data-ready-more>{words.more(String(data.more))}</p>}
    </section>
  )
}

/** One file. It is judged once, as it is first drawn: a plan already on the row does not change under his hand. */
export function ReadyFile({ accountId, day, setups, facts, paused, Row, onForm, file, onAside }: ReadyRowsProps & { readonly file: InboxReady; readonly onAside: () => void }) {
  const all = useWords(SCAN_WORDS)
  const words = all.inbox
  const say = useToast()
  const errorText = useErrorText()
  const [answer] = useState(() => readyAnswer(file, facts))
  if (answer === null) return null

  const aside = (): void => {
    setAside(accountId, file.file_name).catch((cause: unknown) => { say({ key: 'ready-aside', tone: 'error', text: errorText(cause, words.asideError) }) }).finally(onAside)
  }
  const asidePress = <Button variant="ghost" size="sm" data-ready-aside onClick={aside}>{words.aside}</Button>
  if (!answer.ok) return <div className={styles.refused} data-ready-refused><p>{all.paste.refused(answer.refusal)}</p>{asidePress}</div>

  const { seed } = answer
  const minute = seed.plan_expiry_broker_minute ?? null
  const play = playChoices(setups, seed.setup_id ?? null).find((one) => one.value === seed.setup_id)?.title ?? ''
  return (
    <Row
      seed={seed} day={day}
      slots={{
        title: words.title, shut: paused, facts: words.facts(play, minute === null ? null : brokerClockOf(minute)),
        presses: (
          <>
            <Button variant="secondary" size="sm" data-ready-form aria-disabled={paused !== null} onClick={() => { if (paused === null) onForm(seed) }}>{words.inForm}</Button>
            {asidePress}
          </>
        ),
      }}
    />
  )
}

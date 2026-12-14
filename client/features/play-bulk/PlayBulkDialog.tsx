import { type ReactNode, useState } from 'react'

import type { PlayBulkPreview } from '../../../shared/schemas/play-bulk.ts'
import { pastedRefs } from '../../../shared/play-bulk/refs.ts'
import { ApiRefusal } from '../../app/errors.ts'
import { ltr, sentence } from '../../app/locale/isolate.ts'
import { useErrorText, useWords } from '../../app/locale/useWords.ts'
import { ActionRow, Button, ChipGroup, Dialog, Field, TextArea, UNDO_TOAST_MS, useToast } from '../../design/index.ts'
import { COMMON_WORDS } from '../../design/locale/index.ts'
import { playChoices } from '../plays/index.ts'
import { useSettingsLists } from '../settings/index.ts'
import { changePlays } from './api.ts'
import { codeList } from './codeList.ts'
import { LastChangeLine } from './LastChangeLine.tsx'
import { PLAY_BULK_WORDS } from './locale/index.ts'
import styles from './PlayBulk.module.css'
import { playNode } from './playName.ts'
import { PreviewList } from './PreviewList.tsx'
import { askedKey, type BulkAsked, footMessage, tooManyCodes } from './rows.ts'
import { useBulkPreview } from './useBulkPreview.ts'
import type { TakeBack } from './useBulkUndo.tsx'

/**
 * **«تغییر گروهی پلی» — paste, one press on a play, look, one press** (SETUP-BULK-1, D-1190; UI_DESIGN_SYSTEM §4). The preview needs
 * no press of its own; the confirm sends back exactly what the preview said, so whatever changed since is refused and shown
 * again. Ctrl+Enter is the confirm; Esc and × ask first while anything was typed or pressed. A change that failed leaves the
 * dialog and his text as they were (UX rule 4).
 */
export function PlayBulkDialog({ accountId, takeBack, onClose }: { readonly accountId: string; readonly takeBack: TakeBack; readonly onClose: () => void }) {
  const words = useWords(PLAY_BULK_WORDS)
  const common = useWords(COMMON_WORDS)
  const errorText = useErrorText()
  const say = useToast()
  const { setups, reload } = useSettingsLists()
  const [text, setText] = useState('')
  const [target, setTarget] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [stale, setStale] = useState<string | null>(null)

  const { refs, ignored } = pastedRefs(text)
  const asked: BulkAsked = { refs, target }
  const key = askedKey(asked)
  const { answer, current, error, again } = useBulkPreview(accountId, asked)
  const preview = current ? (answer?.preview ?? null) : null
  const ready = preview !== null && preview.blocked === null && target !== null && !tooManyCodes(asked) && preview.counts.cards > 0 && !busy

  const confirm = async (): Promise<void> => {
    if (!ready) return
    setBusy(true)
    setStale(null)
    try {
      const done = await changePlays(accountId, refs, target, preview.expect)
      reload() // the plays' own "in use" counts
      onClose()
      say({
        key: `play-bulk-${done.batch_id}`, tone: 'success', text: words.done(done.changed, playNode(setups, target)),
        action: { label: words.undo, onPress: () => { void takeBack(done.batch_id) } }, lifeMs: UNDO_TOAST_MS,
      })
    } catch (cause: unknown) {
      setBusy(false)
      if (!(cause instanceof ApiRefusal)) return void say({ key: 'play-bulk', tone: 'error', text: errorText(cause, words.saveError) })
      again() // whatever it was refused for, the preview says it now
      if (cause.refused === 'STALE') setStale(key)
      else say({ key: 'play-bulk', tone: 'error', text: typeof cause.detail.ref === 'string' ? sentence(words.saveError, ' · ', ltr(cause.detail.ref)) : words.saveError })
    }
  }

  return (
    <Dialog
      open size="chat" title={words.title} onClose={onClose} dirty={() => text.trim() !== '' || target !== null}
      onKeyDown={(event) => { if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) { event.preventDefault(); void confirm() } }}
    >
      <div className={styles.scroll} data-play-bulk="dialog">
        {answer !== null && <p className={styles.quiet}>{words.account(<bdi dir="auto">{answer.preview.account}</bdi>)}</p>}
        {answer?.preview.last != null && <LastChangeLine last={answer.preview.last} setups={setups} takeBack={takeBack} />}
        <Field label={words.refs} note={words.refsNote(refs.length)}>
          {({ id, describedBy }) => <TextArea id={id} aria-describedby={describedBy} rows={5} autoFocus value={text} data-play-bulk="codes" onChange={(event) => { setText(event.target.value) }} />}
        </Field>
        {ignored.length > 0 && <p className={styles.note} data-play-bulk="ignored">{words.ignored(codeList(ignored))}</p>}
        <div className={styles.target}>
          <span className={styles.label}>{words.target}</span>
          <ChipGroup name="play-bulk-target" label={words.target} value={target} onChange={setTarget} chips={playChoices(setups, target).map(({ value, title }) => ({ value, label: title }))} />
        </div>
        {error !== null && <p className={styles.refused} role="alert">{error} <Button variant="ghost" size="line" onClick={again}>{common.tryAgain}</Button></p>}
        {answer !== null && answer.preview.blocked === null && refs.length > 0 && !tooManyCodes(asked) && (
          <div aria-busy={!current}><PreviewList preview={answer.preview} target={answer.target} setups={setups} /></div>
        )}
      </div>
      <ActionRow ground="dialog" message={<FootLine asked={asked} preview={preview} stale={stale === key} play={target === null ? null : playNode(setups, target)} />}>
        <Button onClick={onClose} data-play-bulk="close">{common.close}</Button>
        <Button variant="primary" disabled={!ready} data-play-bulk="confirm" onClick={() => { void confirm() }}><span>{words.confirm(preview?.counts.cards ?? 0)}</span></Button>
      </ActionRow>
    </Dialog>
  )
}

/** The one line beside the press (`footMessage`), announced when it appears. */
function FootLine({ asked, preview, stale, play }: { readonly asked: BulkAsked; readonly preview: PlayBulkPreview | null; readonly stale: boolean; readonly play: ReactNode }) {
  const words = useWords(PLAY_BULK_WORDS)
  const message = footMessage(asked, preview, stale)
  if (message === null) return null
  const text: ReactNode = message.say === 'too-many' ? words.reason.TOO_MANY(message.max)
    : { sim: words.reason.SIM, retired: words.reason.RETIRED(play), pick: words.pickTarget, stale: words.stale }[message.say]
  return <p className={message.say === 'pick' ? styles.quiet : styles.refused} role="alert" data-play-bulk="message" data-says={message.say}>{text}</p>
}

import type { MouseEvent } from 'react'

import { Icon } from './icons/index.ts'
import styles from './Speaker.module.css'
import { Tooltip } from './Tooltip.tsx'

/**
 * **A voice: the speaker** (DESK-NOTIFY-1, the owner's ruling of 2026-11-23 15:23 and 2026-11-24; D-1096) — the one
 * control that turns a notice or a sound on or off, wherever one is: "the same faint speaker icon, on and off (off a
 * little fainter), for all of this notification feature". Icon only: on is `volume2` in `--text-faint`, off is `volumeX`
 * in `--voice-off`, a step fainter (≥ 3:1 on every ground, `contrast.test.ts` — the disabled grey is not: it fails 3:1).
 * No fill behind the glyph — the state is the glyph and the ink, and the glyph alone says it without colour.
 *
 * - `on`: the voice is on. **`aria-pressed="true"` means the voice is on**, for every speaker.
 * - `label`: what it voices, the same in both states — the accessible name and the tooltip's first line.
 * - `hint`: the state and what a press does — the tooltip's second line, so the words he would have read are one hover
 *   or one Tab away.
 * - `voice`: its marker, `data-voice` — what a spec finds it by.
 * - `onToggle`: the press, with its click — a speaker inside a `<summary>` cancels the click so the press never opens or
 *   closes the run (the guard's mute, DESK-NOTIFY-1B).
 *
 * A thin composition of the shelf's `Tooltip` and `Icon`, as `IconButton`'s `mark` is — not a variant of it (`mark`
 * fills behind the glyph when pressed; a voice does not). Its 24-px box holds the 14-px glyph; the one focus ring.
 */
export interface SpeakerProps {
  readonly on: boolean
  readonly label: string
  readonly hint: string
  readonly voice: string
  readonly onToggle: (event: MouseEvent<HTMLButtonElement>) => void
}

export function Speaker({ on, label, hint, voice, onToggle }: SpeakerProps) {
  const icon = on ? 'volume2' : 'volumeX'
  return (
    <Tooltip text={<>{label}<br />{hint}</>}>
      <button type="button" className={styles.speaker} aria-label={label} aria-pressed={on} data-voice={voice} data-icon={icon} onClick={onToggle}>
        <Icon name={icon} size="glyph" />
      </button>
    </Tooltip>
  )
}

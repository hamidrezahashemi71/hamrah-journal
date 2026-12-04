import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { AlertEvent } from '../../../shared/schemas/alert-event.ts'
import type { MutedToday } from '../../../shared/schemas/telegram-prefs.ts'
import en from './locale/en.ts'
import { MuteTodayToggle } from './MuteTodayToggle.tsx'

/**
 * **This alert's voice, on its line** (DESK-NOTIFY-1B, D-1137; the meaning D-981's): the `Speaker` — on while the alert may
 * reach him, the crossed speaker once he silenced its rule for the broker day — named for what it voices in both states, no
 * words on the line; `data-mute-today` keeps `on` = silenced while `aria-pressed` is the voice's; offered only on a line that
 * reached the Telegram step (unchanged).
 */
const ALERT = { id: 'a1', rule: 'R13a', subject: '', broker_day: '2026-12-04' } as unknown as AlertEvent
const SILENCED: MutedToday[] = [{ broker_day: '2026-12-04', rule: 'R13a', subject: '' }]
const markup = (muted: readonly MutedToday[], reachedTelegram = true): string =>
  renderToStaticMarkup(createElement(MuteTodayToggle, { alert: ALERT, muted, reachedTelegram, words: en, onChanged: () => undefined }))
const speakerOf = (html: string): string => /<button[^>]*data-voice="mute_today"[^>]*>/.exec(html)?.[0] ?? ''

describe('the alert’s voice', () => {
  it('on: the sounding speaker, pressed, named «This alert’s voice» — and no words on the line', () => {
    const html = markup([])
    expect(html).toContain('data-mute-today="off"')
    expect(speakerOf(html)).toContain('aria-pressed="true"')
    expect(speakerOf(html)).toContain('data-icon="volume2"')
    expect(speakerOf(html)).toContain('aria-label="This alert’s voice"')
    expect(html.replaceAll(/<[^>]+>/g, '')).toBe('')
  })

  it('silenced: the crossed speaker, not pressed, the same name; data-mute-today keeps its sense', () => {
    const html = markup(SILENCED)
    expect(html).toContain('data-mute-today="on"')
    expect(speakerOf(html)).toContain('aria-pressed="false"')
    expect(speakerOf(html)).toContain('data-icon="volumeX"')
    expect(speakerOf(html)).toContain('aria-label="This alert’s voice"')
  })

  it('a line that never reached Telegram has none', () => {
    expect(markup([], false)).toBe('')
  })
})

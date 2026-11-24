import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { Speaker } from './Speaker.tsx'

/**
 * **A voice: the speaker** (DESK-NOTIFY-1, D-1096): both states — the glyph (`volume2` on, `volumeX` off, a picture that
 * says the state without colour), `aria-pressed` true for a voice that is on, the same accessible name in both, no
 * visible words, and its marker for the specs. The tooltip's two lines are Radix's, opened on hover or focus — the e2e
 * reads them; static markup holds the trigger.
 */
const markup = (on: boolean): string =>
  renderToStaticMarkup(createElement(Speaker, { on, label: 'Sound when a plan fills', hint: on ? 'On — press to turn it off.' : 'Off — press to turn it on.', voice: 'fill_sound', onToggle: () => undefined }))

describe('the speaker', () => {
  it('on: the sounding speaker, pressed, named by what it voices', () => {
    const on = markup(true)
    expect(on).toMatch(/^<button [^>]*type="button"/)
    expect(on).toContain('aria-pressed="true"')
    expect(on).toContain('aria-label="Sound when a plan fills"')
    expect(on).toContain('data-voice="fill_sound"')
    expect(on).toContain('data-icon="volume2"')
  })

  it('off: the crossed speaker, not pressed, the same name — the state is the glyph, never the words', () => {
    const off = markup(false)
    expect(off).toContain('aria-pressed="false"')
    expect(off).toContain('aria-label="Sound when a plan fills"')
    expect(off).toContain('data-icon="volumeX"')
  })

  it('draws no words beside its glyph, and the two glyphs differ', () => {
    for (const on of [true, false]) expect(markup(on).replaceAll(/<[^>]+>/g, '')).toBe('')
    const glyph = (on: boolean): string => /<svg[\s\S]*<\/svg>/.exec(markup(on))?.[0] ?? ''
    expect(glyph(true)).not.toBe('')
    expect(glyph(true)).not.toBe(glyph(false))
  })
})

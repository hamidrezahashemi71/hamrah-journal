import fs from 'node:fs'
import path from 'node:path'

import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { LanguageContext } from '../../app/locale/useWords.ts'
import type { DrawnReading } from './captions.ts'
import { DayClock } from './DayClock.tsx'
import { LedFace } from './LedFace.tsx'
import type { Wall } from './reading.ts'

/**
 * **The day's clock, drawn** (CLOCK-1 C3a–C3b, D-1168, D-1170; the plan's §5.1) — static markup (D-034): the analogue face to his
 * reference's numbers (Q1 = A1), the caption that says whose time it is, the local line by his switch, the name. The readings
 * are written out by hand; `reading.test.ts` proves how they are made. Red-proofs, against this file alone: the 60 minute
 * ticks drawn; the reduced-motion rule removed.
 */
const BROKER: DrawnReading = {
  shows: 'broker', wall: { h: 10, m: 9, s: 37 }, local: { h: 11, m: 39, s: 37 },
  broker: 'Test Broker', offsetMinutes: 120, measuredDay: '2026-11-26', staleDay: null,
}
const STALE: DrawnReading = { ...BROKER, measuredDay: '2026-11-27', staleDay: '2026-11-27' }
const LOCAL: DrawnReading = { shows: 'local', wall: { h: 11, m: 39, s: 37 } }
const PLAYED: DrawnReading = { shows: 'played', wall: { h: 10, m: 9, s: null }, local: { h: 11, m: 39, s: null }, offsetMinutes: 120 }
const ZONE = 'Test Zone'
/** A figure in an attribute, isolated left to right (`ltrPlain`, D-1139). */
const iso = (text: string): string => `⁦${text}⁩`

const drawn = (reading: DrawnReading, { language = 'en', localLine = 'shown' }: { language?: 'en' | 'fa'; localLine?: 'shown' | 'hidden' } = {}): string =>
  renderToStaticMarkup(createElement(LanguageContext.Provider, { value: language }, createElement(DayClock, { reading, zone: ZONE, localLine })))

const count = (html: string, needle: string): number => html.split(needle).length - 1
const css = fs.readFileSync(path.join(import.meta.dirname, 'DayClock.module.css'), 'utf8')
/** One rule's body from the stylesheet, outside any media block. */
const rule = (selector: string): string => new RegExp(`(?:^|\\n)${selector.replace('.', '\\.')}\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? ''

describe('the analogue face (his Q1 = A1)', () => {
  it('draws exactly the 12 batons — the four at 12, 3, 6 and 9 the gold ones — and no minute tick, no numeral', () => {
    const html = drawn(BROKER)
    expect(count(html, 'data-baton="major"')).toBe(4)
    expect(count(html, 'data-baton="minor"')).toBe(8)
    expect(count(html, '<rect')).toBe(12 + 2) // the batons and the two bar hands
    const turns = (sort: string): string[] => [...html.matchAll(new RegExp(`transform="rotate\\((\\d+) 80 80\\)" data-baton="${sort}"`, 'g'))].map((match) => match[1] ?? '')
    expect(turns('major')).toEqual(['0', '90', '180', '270'])
    expect(turns('minor')).toEqual(['30', '60', '120', '150', '210', '240', '300', '330'])
    expect(html).not.toMatch(/<text/)
  })

  it('wears the gold on the four batons and the minute hand, the mark’s stroke on the hollow hour hand', () => {
    expect(rule('.major')).toMatch(/fill:\s*var\(--clock-gold\)/)
    expect(rule('.minuteHand')).toMatch(/fill:\s*var\(--clock-gold\)/)
    expect(rule('.hourHand')).toMatch(/fill:\s*none/)
    expect(rule('.hourHand')).toMatch(/stroke:\s*var\(--mark-stroke\)/)
    expect(rule('.minor')).toMatch(/fill:\s*var\(--text-primary\)/)
  })

  it('keeps the hour hand hollow at 160 px: a stroke of at least 1 px, an opening of at least 3', () => {
    const stroke = Number(/stroke-width:\s*([\d.]+)/.exec(rule('.hourHand'))?.[1])
    const width = Number(/<rect[^>]*width="([\d.]+)"[^>]*data-hand="hour"/.exec(drawn(BROKER))?.[1])
    expect(stroke).toBeGreaterThanOrEqual(1)
    expect(width - stroke).toBeGreaterThanOrEqual(3)
    expect(drawn(BROKER)).toMatch(/<svg[^>]*width="160"[^>]*height="160"/)
  })

  it('turns the hands to the time: at 10:09:37 the hour at 304.5°, the minute at 54°, the second at 222°', () => {
    const html = drawn(BROKER)
    expect(html).toMatch(/transform="rotate\(304\.5 80 80\)" data-hand="hour"/)
    expect(html).toMatch(/transform="rotate\(54 80 80\)" data-hand="minute"/)
    expect(html).toMatch(/transform="rotate\(222 80 80\)" data-hand="second"/)
  })

  it('draws no second hand on a played clock, and says it is the simulator’s', () => {
    const html = drawn(PLAYED)
    expect(html).not.toContain('data-hand="second"')
    expect(html).toContain('data-day-clock="played"')
    expect(html).toContain('data-played=""')
    expect(html).toContain('>Simulator time<')
    expect(html).toContain('data-clock-time="10:09"')
  })

  it('hides the second hand under reduced motion — the stylesheet’s own rule', () => {
    const block = /@media \(prefers-reduced-motion: reduce\)\s*\{([\s\S]*?)\n\}/.exec(css)?.[1] ?? ''
    expect(block).toMatch(/\.secondHand\s*\{\s*display:\s*none;\s*\}/)
  })

  it('never mirrors: the face carries no direction of text, its drawing is hidden from the reader', () => {
    expect(drawn(BROKER, { language: 'fa' })).toMatch(/<svg[^>]*aria-hidden="true"/)
    expect(css).not.toMatch(/scaleX\(-1\)|\[dir/)
  })
})

describe('whose time it is — the caption and the name', () => {
  it('the broker’s word is the account’s own, and the name says it with the time to the minute', () => {
    const html = drawn(BROKER)
    expect(html).toContain('>Test Broker time<')
    expect(html).toContain(`aria-label="Test Broker time ${iso('10:09')}. Press for the LED face."`)
    expect(html).toContain('data-day-clock="broker"')
    expect(html).not.toContain('data-clock-stale')
  })

  it('says a stored offset that is not today’s on the face — «· measured {day}» — in both languages', () => {
    const html = drawn(STALE)
    expect(html).toContain('data-clock-stale="2026-11-27"')
    expect(html).toContain('>Test Broker time · measured <bdi dir="ltr">2026-11-27</bdi></p>')
    expect(html).toContain(`aria-label="Test Broker time · measured ${iso('2026-11-27')} ${iso('10:09')}. Press for the LED face."`)
    expect(drawn(STALE, { language: 'fa' })).toContain('>ساعت Test Broker · اندازه‌گیری <bdi dir="ltr">2026-11-27</bdi></p>')
  })

  it('says his own clock is shown where no broker clock can be read', () => {
    const html = drawn(LOCAL)
    expect(html).toContain('>Test Zone time<')
    expect(html).toContain('data-day-clock="local"')
  })
})

describe('the local line, by his switch «Show local time»', () => {
  it('stands under the broker’s face when shown — §87’s own line, his time to the second', () => {
    expect(drawn(BROKER)).toMatch(/data-clock-local="true">11:39:37 Test Zone</)
  })

  it('is absent when his switch is off', () => {
    expect(drawn(BROKER, { localLine: 'hidden' })).not.toContain('data-clock-local')
  })

  it('is absent when the face is his own clock — it would say the same twice', () => {
    expect(drawn(LOCAL)).not.toContain('data-clock-local')
  })

  it('on a played clock, says his clock to the minute', () => {
    expect(drawn(PLAYED)).toMatch(/data-clock-local="true">11:39 Test Zone</)
  })
})

describe('the LED face (his Q2 = L3) and the press', () => {
  const led = (wall: Wall): string => renderToStaticMarkup(createElement(LedFace, { wall }))

  it('HH:MM lit over the font’s unlit «88:88», the seconds a smaller pair — left to right, hidden from the reader', () => {
    const html = led({ h: 10, m: 9, s: 37 })
    expect(html).toMatch(/^<span[^>]*dir="ltr" aria-hidden="true">/)
    expect(html).toMatch(/>88:88<\/span><span[^>]*data-led-time="true">10:09<\/span>/)
    expect(html).toMatch(/data-led-seconds="true"><span[^>]*>88<\/span><span[^>]*>37<\/span>/)
  })

  it('draws no seconds on a played clock', () => {
    expect(led({ h: 10, m: 9, s: null })).not.toContain('data-led-seconds')
  })

  it('wears the clock’s gold on the lit time, the secondary ink on the seconds, the hover ground on the unlit segments', () => {
    expect(rule('.lit')).toMatch(/color:\s*var\(--clock-gold\)/)
    expect(rule('.unlit')).toMatch(/color:\s*var\(--bg-hover\)/)
    expect(css).toMatch(/\.ledSeconds \.lit\s*\{[^}]*color:\s*var\(--text-secondary\)/)
  })

  it('hides the seconds pair under reduced motion, as the second hand', () => {
    const block = /@media \(prefers-reduced-motion: reduce\)\s*\{([\s\S]*?)\n\}/.exec(css)?.[1] ?? ''
    expect(block).toMatch(/\.ledSeconds\s*\{\s*display:\s*none;\s*\}/)
  })

  it('takes DSEG7 Classic from its own woff2, its OFL 1.1 licence beside it', () => {
    expect(css).toMatch(/@font-face\s*\{[^}]*font-family:\s*'DSEG7 Classic';[^}]*src:\s*url\('\.\/fonts\/DSEG7Classic-Regular\.woff2'\) format\('woff2'\)/)
    expect(rule('.led')).toMatch(/font-family:\s*'DSEG7 Classic'/)
    const font = fs.readFileSync(path.join(import.meta.dirname, 'fonts', 'DSEG7Classic-Regular.woff2'))
    expect(font.subarray(0, 4).toString('latin1')).toBe('wOF2')
    expect(font.length).toBe(5188)
    const licence = fs.readFileSync(path.join(import.meta.dirname, 'fonts', 'DSEG-LICENSE.txt'), 'utf8')
    expect(licence).toContain('SIL OPEN FONT LICENSE Version 1.1')
    expect(licence).toContain('keshikan')
  })

  it('the face is the press: a button named by whose time, the time and the face a press turns to — the analogue by default', () => {
    expect(drawn(BROKER)).toMatch(new RegExp(`<button type="button"[^>]*aria-label="Test Broker time ${iso('10:09')}. Press for the LED face."[^>]*data-clock-face="analogue"`))
    expect(drawn(BROKER, { language: 'fa' })).toMatch(new RegExp(`aria-label="ساعت Test Broker ${iso('10:09')}. برای ساعت دیجیتال بزنید."`))
  })
})

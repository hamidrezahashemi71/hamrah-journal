import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

import { tipPalette } from './palette.ts'
import {
  deskDoorOf, lifeOf, noticeWindowEnv, readTokenSheet, textDirection, TIP_WINDOW_OFF, tipWindowEnv, tipWindowFor, type NoticeWindowRequest, type TipWindow, type TipWindowRequest,
} from './window.ts'

/**
 * **The rotation's window, short of drawing it** (MENTOR-1B; the owner's ruling R1) — off in code wherever it must never
 * speak (the simulator, a test journal, another system: no test run can open a window on his screen); its words and
 * colours in the environment, never the command; its colours the app's own tokens; and its script ASCII and valid.
 *
 * **And the journal's one desktop door** (EXEC-CANCEL-1, D-1090): a notice's lines in their own variables (the tip's text
 * path untouched), no answer words, no countdown, the mark in `--danger`; the door wears the page's theme and language,
 * reads no answer, says a missing palette once and reports a window that throws. Red-proofed against this file alone: the
 * notice's lines put in the tip's text variable; a notice given a countdown; a notice given the tip's kill timer.
 */
const SCRIPT = fileURLToPath(new URL('tip-window.ps1', import.meta.url))

const REQUEST: TipWindowRequest = {
  text: 'در معاملهٔ باز، به سود و زیان لحظه‌ای نگاه نکن.', mentor: 'Jeff Holden (SMB)', seconds: 30, rtl: true,
  words: { useful: 'به‌دردبخور بود', notNow: 'الان نه', close: 'بستن' },
  palette: { ground: '#2a2620', edge: '#554e44', ink: '#ede7dd', quiet: '#a59b91', hover: '#3a342c', mark: '#da886c' },
}

describe('where the window may speak', () => {
  it('is off in the simulator, under HAMRAH_DATA_ROOT — every test journal — and off Windows', () => {
    expect(tipWindowFor({}, 'SIM', 'win32')).toBe(TIP_WINDOW_OFF)
    expect(tipWindowFor({ HAMRAH_DATA_ROOT: 'data-e2e/s1' }, 'WORK', 'win32')).toBe(TIP_WINDOW_OFF)
    expect(tipWindowFor({}, 'WORK', 'linux')).toBe(TIP_WINDOW_OFF)
    expect(tipWindowFor({}, 'WORK', 'win32')).not.toBe(TIP_WINDOW_OFF)
  })
})

describe('what the window is handed', () => {
  it('carries every word and colour in its own variable', () => {
    expect(tipWindowEnv(REQUEST)).toEqual({
      HAMRAH_TIP_TEXT: REQUEST.text, HAMRAH_TIP_MENTOR: 'Jeff Holden (SMB)', HAMRAH_TIP_SECONDS: '30', HAMRAH_TIP_RTL: '1',
      HAMRAH_TIP_TEXT_DIR: 'rtl', HAMRAH_TIP_MENTOR_DIR: 'ltr',
      HAMRAH_TIP_USEFUL: 'به‌دردبخور بود', HAMRAH_TIP_NOT_NOW: 'الان نه', HAMRAH_TIP_CLOSE: 'بستن',
      HAMRAH_TIP_GROUND: '#2a2620', HAMRAH_TIP_EDGE: '#554e44', HAMRAH_TIP_INK: '#ede7dd', HAMRAH_TIP_QUIET: '#a59b91', HAMRAH_TIP_HOVER: '#3a342c',
    })
  })

  it('gives each text its own direction by its first strong letter, as dir="auto" does', () => {
    expect(textDirection('«۳۰ هشدار» first')).toBe('rtl')
    expect(textDirection('(Jeff Holden (SMB))')).toBe('ltr')
    expect(textDirection('M1 روی کاغذ')).toBe('ltr')
    expect(textDirection('— 42 —')).toBe('')
  })

  it('wears the app’s own tokens in every theme — the values UI_DESIGN_SYSTEM §2.1 tables', () => {
    const sheet = readTokenSheet() ?? ''
    expect(tipPalette(sheet, 'dark')).toEqual({ ground: '#2a2620', edge: '#554e44', ink: '#ede7dd', quiet: '#a59b91', hover: '#3a342c', mark: '#da886c' })
    expect(tipPalette(sheet, 'light')).toEqual({ ground: '#ffffff', edge: '#b9b2a0', ink: '#241f19', quiet: '#6f6656', hover: '#efece5', mark: '#b6421f' })
    expect(tipPalette(sheet, 'sunrise')).toEqual({ ground: '#15153f', edge: '#3a3a6a', ink: '#ffffff', quiet: '#acaec2', hover: '#1c1c45', mark: '#ef5350' })
  })

  it('answers null — no window — when a token does not resolve to a plain colour', () => {
    expect(tipPalette(':root {\n  --bg-raised: var(--nowhere);\n}', 'dark')).toBeNull()
    expect(tipPalette('', 'dark')).toBeNull()
  })
})

describe('the journal’s one desktop door (EXEC-CANCEL-1, D-1090)', () => {
  const NOTICE: NoticeWindowRequest = {
    lines: ['متاتریدر لغو سفارش XAUUSD فروش 0.16 را نپذیرفت: متاتریدر به سرور بروکر وصل نبود (کد 10031) — سفارش هنوز در متاتریدر است.', 'XAUUSD 0.16'],
    quiet: '10:56 بروکر', mark: 'danger', stay: 'until-closed', rtl: true, close: 'بستن', palette: REQUEST.palette,
  }

  it('hands a notice its lines in their own variables — each its own direction — no answer words, no countdown, the mark', () => {
    expect(noticeWindowEnv(NOTICE)).toEqual({
      HAMRAH_TIP_TEXT: '', HAMRAH_TIP_TEXT_DIR: '', HAMRAH_TIP_LINES: `${NOTICE.lines[0] ?? ''}\nXAUUSD 0.16`, HAMRAH_TIP_LINE_DIRS: 'rtl\nltr',
      HAMRAH_TIP_MENTOR: '10:56 بروکر', HAMRAH_TIP_MENTOR_DIR: 'rtl', HAMRAH_TIP_SECONDS: '0', HAMRAH_TIP_RTL: '1',
      HAMRAH_TIP_USEFUL: '', HAMRAH_TIP_NOT_NOW: '', HAMRAH_TIP_CLOSE: 'بستن', HAMRAH_TIP_MARK: '#da886c',
      HAMRAH_TIP_GROUND: '#2a2620', HAMRAH_TIP_EDGE: '#554e44', HAMRAH_TIP_INK: '#ede7dd', HAMRAH_TIP_QUIET: '#a59b91', HAMRAH_TIP_HOVER: '#3a342c',
    })
    expect(noticeWindowEnv({ ...NOTICE, mark: 'none' }).HAMRAH_TIP_MARK).toBe('')
    // One text line each: a break inside a line never splits it.
    expect(noticeWindowEnv({ ...NOTICE, lines: ['one\r\ntwo'] }).HAMRAH_TIP_LINES).toBe('one two')
  })

  it('starts a notice that stays until × with no kill timer; a tip, its seconds and ten minutes for his hover', () => {
    expect(lifeOf(NOTICE)).toEqual({})
    expect(lifeOf(REQUEST)).toEqual({ timeout: 30_000 + 10 * 60_000 })
  })

  it('leaves a tip’s variables as they were — no lines, no mark', () => {
    expect(Object.keys(tipWindowEnv(REQUEST))).not.toContain('HAMRAH_TIP_LINES')
    expect(Object.keys(tipWindowEnv(REQUEST))).not.toContain('HAMRAH_TIP_MARK')
  })

  it('wears the page’s last theme and language, the tips’ own «بستن», and reads no answer — it writes no impression', () => {
    const drawn: Parameters<TipWindow>[0][] = []
    const window: TipWindow = (request, answered) => { drawn.push(request); answered('USEFUL') }
    let theme: 'dark' | 'light' = 'light'
    const door = deskDoorOf(window, (wanted) => ({ ...REQUEST.palette, ground: wanted === 'light' ? '#ffffff' : '#2a2620' }), () => theme, () => 'en', () => undefined)
    door.say({ lines: ['MetaTrader refused to cancel XAUUSD sell 0.16'], quiet: '10:56 broker time', mark: 'danger', stay: 'until-closed' })
    theme = 'dark'
    door.say({ lines: ['again'], quiet: '', mark: 'none', stay: 'until-closed' })
    expect(drawn).toMatchObject([
      { lines: ['MetaTrader refused to cancel XAUUSD sell 0.16'], rtl: false, close: 'Close', palette: { ground: '#ffffff' }, stay: 'until-closed' },
      { lines: ['again'], palette: { ground: '#2a2620' } },
    ])
  })

  it('says a missing palette once and draws nothing; reports a window that throws; never throws itself', () => {
    const reported: unknown[] = []
    let drawn = 0
    const quiet = deskDoorOf(() => { drawn += 1 }, () => null, () => 'dark', () => 'fa', (cause) => reported.push(cause))
    quiet.say({ lines: ['x'], quiet: '', mark: 'danger', stay: 'until-closed' })
    quiet.say({ lines: ['x'], quiet: '', mark: 'danger', stay: 'until-closed' })
    expect([drawn, reported.length]).toEqual([0, 1])
    const broken = deskDoorOf(() => { throw new Error('no PowerShell') }, () => REQUEST.palette, () => 'dark', () => 'fa', (cause) => reported.push(cause))
    expect(() => { broken.say({ lines: ['x'], quiet: '', mark: 'danger', stay: 'until-closed' }) }).not.toThrow()
    expect(reported).toHaveLength(2)
  })
})

describe('the window’s script', () => {
  it('is ASCII — Windows PowerShell 5.1 reads a file with no byte-order mark in the ANSI code page', () => {
    const bytes = readFileSync(SCRIPT)
    expect([...bytes].filter((byte) => byte > 0x7e || (byte < 0x20 && byte !== 0x0a && byte !== 0x0d && byte !== 0x09))).toEqual([])
  })

  it.runIf(process.platform === 'win32')('parses with no error under Windows PowerShell', () => {
    const errors = execFileSync('powershell.exe', [
      '-NoProfile', '-NonInteractive', '-Command',
      `$e = $null; [void][System.Management.Automation.Language.Parser]::ParseFile($env:HAMRAH_SCRIPT, [ref]$null, [ref]$e); $e.Count`,
    ], { env: { ...process.env, HAMRAH_SCRIPT: SCRIPT }, encoding: 'utf8', windowsHide: true })
    expect(errors.trim()).toBe('0')
  })
})

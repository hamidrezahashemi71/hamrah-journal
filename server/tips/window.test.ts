import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

import { tipPalette } from './palette.ts'
import { readTokenSheet, textDirection, TIP_WINDOW_OFF, tipWindowEnv, tipWindowFor, type TipWindowRequest } from './window.ts'

/**
 * **The rotation's window, short of drawing it** (MENTOR-1B; the owner's ruling R1) — off in code wherever it must never
 * speak (the simulator, a test journal, another system: no test run can open a window on his screen); its words and
 * colours in the environment, never the command; its colours the app's own tokens; and its script ASCII and valid.
 */
const SCRIPT = fileURLToPath(new URL('tip-window.ps1', import.meta.url))

const REQUEST: TipWindowRequest = {
  text: 'در معاملهٔ باز، به سود و زیان لحظه‌ای نگاه نکن.', mentor: 'Jeff Holden (SMB)', seconds: 30, rtl: true,
  words: { useful: 'به‌دردبخور بود', notNow: 'الان نه', close: 'بستن' },
  palette: { ground: '#2a2620', edge: '#554e44', ink: '#ede7dd', quiet: '#a59b91', hover: '#3a342c' },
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
    expect(tipPalette(sheet, 'dark')).toEqual({ ground: '#2a2620', edge: '#554e44', ink: '#ede7dd', quiet: '#a59b91', hover: '#3a342c' })
    expect(tipPalette(sheet, 'light')).toEqual({ ground: '#ffffff', edge: '#b9b2a0', ink: '#241f19', quiet: '#6f6656', hover: '#efece5' })
    expect(tipPalette(sheet, 'sunrise')).toEqual({ ground: '#15153f', edge: '#3a3a6a', ink: '#ffffff', quiet: '#acaec2', hover: '#1c1c45' })
  })

  it('answers null — no window — when a token does not resolve to a plain colour', () => {
    expect(tipPalette(':root {\n  --bg-raised: var(--nowhere);\n}', 'dark')).toBeNull()
    expect(tipPalette('', 'dark')).toBeNull()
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

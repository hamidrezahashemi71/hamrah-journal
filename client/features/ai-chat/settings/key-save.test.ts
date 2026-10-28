import { describe, expect, it } from 'vitest'

import fa from '../locale/fa.ts'
import { keyInputOf, keyRefusalText } from './key-save.ts'

/**
 * **Four failures, four lines** (AI-1B item 00, owner 2026-10-28 23:11). Red-proof against this file alone: the
 * form's old single sentence put back as every case's text turned each red.
 */
const KEY = 'sk-ant-api03-SENTINEL0000aaaa1111bbbb2222cccc3333'
const say = fa.settings

describe('saving the key', () => {
  it('names the key’s format before the date, and the date when the key reads', () => {
    expect(keyInputOf('sk-ant-short', '')).toEqual({ ok: false, refused: { state: 'format' } })
    expect(keyInputOf(KEY, '')).toEqual({ ok: false, refused: { state: 'date' } })
    expect(keyInputOf(KEY, '2026-11-27')).toEqual({ ok: true, input: { key: KEY, expires_on: '2026-11-27' } })
  })

  it('gives each refusal its own line, the server’s code in Latin digits', () => {
    expect(keyRefusalText({ state: 'format' }, say)).toBe('قالب کلید نادرست — با sk-ant- شروع می‌شود')
    expect(keyRefusalText({ state: 'date' }, say)).toBe('تاریخ انقضا لازم است')
    expect(keyRefusalText({ state: 'secrets' }, say)).toBe('ذخیره در secrets ناموفق')
    expect(keyRefusalText({ state: 'server', code: 404 }, say)).toBe('سرور پاسخ نداد (کد 404)')
    expect(keyRefusalText({ state: 'unreachable' }, say)).toBe('سرور پاسخ نداد')
  })
})

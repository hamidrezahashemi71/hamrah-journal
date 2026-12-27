import { afterEach, describe, expect, it, vi } from 'vitest'

import { ApiRefusal, errorText } from '../../../../../app/errors.ts'
import { inHisWords } from './refusedCreate.ts'

/** The two refusals of a plan file's save, in his words (SCAN-2, D-1271): a lost answer is never told as «nothing was saved». */
afterEach(() => { vi.unstubAllGlobals() })

describe('a plan file’s refused save', () => {
  it('already taken: says the plan may be there, and reads the day again', () => {
    const heard = vi.fn()
    vi.stubGlobal('window', { dispatchEvent: heard })
    const cause = inHisWords(new ApiRefusal('server words', 'INBOX_TAKEN', {}))
    expect(errorText(cause, 'fa', '')).toBe('پلنِ این فایل قبلاً ذخیره شده و چیز دیگری ذخیره نشد — کارتش را در صفحهٔ روز ببینید.')
    expect(errorText(cause, 'en', '')).toContain('already saved')
    expect(heard).toHaveBeenCalledTimes(1)
  })

  it('no longer ready: says so; any other refusal, a pause’s too, is left as it was', () => {
    expect(errorText(inHisWords(new ApiRefusal('server words', 'INBOX_GONE', {})), 'fa', '')).toContain('چیزی ذخیره نشد')
    for (const other of [new ApiRefusal('server words', 'PAUSED', {}), new Error('offline'), 'odd']) expect(inHisWords(other)).toBe(other)
  })
})

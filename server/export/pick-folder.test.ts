import { describe, expect, it } from 'vitest'

import { folderPickerFor, NO_FOLDER } from './pick-folder.ts'

/** **No test opens a window** (D-899): a run with `HAMRAH_DATA_ROOT` set gets the picker that answers "nothing picked". */
describe('folderPickerFor', () => {
  it('opens no dialog in a run with HAMRAH_DATA_ROOT set — every test and every e2e shard', async () => {
    const picker = folderPickerFor({ HAMRAH_DATA_ROOT: 'C:\\tmp\\journal' })
    expect(picker).toBe(NO_FOLDER)
    expect(await picker('C:\\Forex Trading\\journal-exports')).toBeNull()
  })

  it('treats a blank HAMRAH_DATA_ROOT as unset — his own journal, which may ask Windows', () => {
    expect(folderPickerFor({ HAMRAH_DATA_ROOT: '  ' }) === NO_FOLDER).toBe(process.platform !== 'win32')
  })
})

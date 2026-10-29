import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { ROOT, sourceFilesUnder } from '../../../shared/source-files.ts'

/**
 * **A token or a key is written by its own block's own button, and by nothing else** (UX-6B, D-819; C2). Each secret
 * has one writer in the client — the Telegram form, the Claude key's block, the executor token's block, all three in
 * Settings → «اتصال‌ها» — and none of them takes part in a category's «ذخیره» (`useSettingsBlock`), so no category save
 * can ever carry one. The show-once behaviour itself is unchanged: each writer empties its box once the save is in.
 */
const WRITERS: Readonly<Record<string, string>> = {
  saveTelegram: 'client/features/settings/telegram/TelegramSection.tsx',
  saveAiKey: 'client/features/ai-chat/settings/AiKeyBlock.tsx',
  saveExecutorToken: 'client/features/plan-executor/settings/ExecutorTokenBlock.tsx',
}

/** Where each is defined — its api module — is not a write. */
const DEFINED_IN = ['client/features/settings/telegram/api.ts', 'client/features/ai-chat/api.ts', 'client/features/plan-executor/api.ts']

describe('the secrets’ own saves (UX-6B, C2)', () => {
  const sources = sourceFilesUnder('client').filter((file) => !file.endsWith('.test.ts') && !DEFINED_IN.includes(file))

  it.each(Object.entries(WRITERS))('%s is called from %s alone', (writer, file) => {
    const callers = sources.filter((one) => new RegExp(`\\b${writer}\\(`).test(readFileSync(join(ROOT, one), 'utf8')))
    expect(callers).toEqual([file])
  })

  it.each(Object.values(WRITERS))('%s never joins a category’s save', (file) => {
    expect(readFileSync(join(ROOT, file), 'utf8')).not.toMatch(/useSettingsBlock/)
  })

  it.each(Object.values(WRITERS))('%s empties the secret’s box once it is saved (show-once)', (file) => {
    expect(readFileSync(join(ROOT, file), 'utf8')).toMatch(/set(?:Form\(\(current\) => \(\{ \.\.\.current, token: '' \}\)\)|Token\(''\)|Key\(''\))/)
  })
})

import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    // The data layer is synchronous and every test owns its own temp DB and media
    // root, but they share process-wide cwd-relative paths, so keep it single-file.
    fileParallelism: false,
  },
})

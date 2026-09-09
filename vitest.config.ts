import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

/**
 * Two projects, split by filename rather than by directory, so that tests stay colocated
 * with the code they cover (CLAUDE.md rule 9) and adding a card kind still touches exactly
 * one folder — its test included.
 *
 *   unit         pure functions, schemas, the registry.        no I/O
 *   integration  *.integration.test.ts, a real temp SQLite file. Filled on day 2.
 *
 * The integration project is wired but empty until day 2, so `test:integration` passes
 * `--passWithNoTests` on the command line. That flag is deliberately NOT set here: at the
 * root it would apply to `unit` too, and a unit suite that silently disappeared would go
 * green instead of red. Day 2 drops the flag.
 */
export default defineConfig({
  resolve: {
    alias: {
      '@shared': fileURLToPath(new URL('./shared', import.meta.url)),
    },
  },
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          include: ['**/*.test.ts'],
          exclude: ['**/node_modules/**', '**/*.integration.test.ts'],
        },
      },
      {
        extends: true,
        test: {
          name: 'integration',
          include: ['**/*.integration.test.ts'],
          exclude: ['**/node_modules/**'],
        },
      },
    ],
  },
})

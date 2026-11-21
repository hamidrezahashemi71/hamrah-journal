import { z } from 'zod'

/**
 * **zod reads without compiling** (SEC-1, D-1060). zod 4 probes whether it may compile a fast parser with
 * `new Function('')` when its first object schema is built; the page's policy allows no script from a string, so the
 * probe — caught by zod, harmless — is reported as a violation on every load. `jitless` skips the probe and parses the
 * same values the same way. Imported first by `main.tsx`, before any module that builds a schema.
 */
z.config({ jitless: true })

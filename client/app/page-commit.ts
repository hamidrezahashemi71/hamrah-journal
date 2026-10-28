/**
 * **The commit this page was built from** (AI-1B item 00, D-804) — `vite.config.ts` bakes it in as
 * `__HAMRAH_PAGE_COMMIT__`. Null when there was no readable `.git`, and under Vitest, which reads no Vite `define`.
 */
declare const __HAMRAH_PAGE_COMMIT__: string | null | undefined

export const PAGE_COMMIT: string | null = typeof __HAMRAH_PAGE_COMMIT__ === 'string' ? __HAMRAH_PAGE_COMMIT__ : null

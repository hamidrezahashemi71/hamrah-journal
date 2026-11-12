import path from 'node:path'
import { fileURLToPath } from 'node:url'

import type { Plugin, UserConfig } from 'vite'

import base from '../vite.config.ts'

/**
 * **The production client, built into `opt/out/bundle/` with source maps — never into `dist/`** (OPT-0).
 *
 * Until the DEPLOY-1 cut-over his journal serves THIS tree's `dist/`, so `pnpm build` (which empties and refills it)
 * would change the page he has open. This is `vite.config.ts` itself — same root, plugins, define, aliases — with `build`
 * **replaced whole** rather than merged, so its `outDir: '../dist'` cannot survive, and `outsideDist` refuses the build
 * unless the folder Vite resolved is inside `opt/out/`.
 *
 *     node node_modules/vite/bin/vite.js build --config opt/vite.opt.config.ts
 */
const OPT_OUT = fileURLToPath(new URL('./out', import.meta.url))
export const OPT_BUNDLE = path.join(OPT_OUT, 'bundle')

function outsideDist(): Plugin {
  return {
    name: 'opt-outside-dist',
    configResolved(config) {
      const relative = path.relative(OPT_OUT, path.resolve(config.root, config.build.outDir))
      if (relative === '' || relative.startsWith('..') || path.isAbsolute(relative)) {
        throw new Error(`opt/vite.opt.config.ts refused: the build would write to ${config.build.outDir}, outside opt/out/`)
      }
    },
  }
}

const config: UserConfig = {
  ...base,
  plugins: [...(base.plugins ?? []), outsideDist()],
  cacheDir: path.join(OPT_OUT, 'vite-cache'),
  build: { outDir: OPT_BUNDLE, emptyOutDir: true, sourcemap: true, reportCompressedSize: true },
}

export default config

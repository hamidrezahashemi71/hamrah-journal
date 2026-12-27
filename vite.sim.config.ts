import { fileURLToPath } from 'node:url'

import { mergeConfig, type Plugin, type PluginOption } from 'vite'

import { withBrowserClock } from './server/sim/browser-clock.ts'
import base, { PAGE_POLICY_PLUGIN, pagePolicyHeaders } from './vite.config.ts'

/**
 * **The SIM page under Vite, for the SIM e2e spec** (SIM-1, D-735) — `vite.config.ts` itself, plus the one thing the SIM
 * journal's server does for its built page: the clock's tag first in the head (`withBrowserClock`). The script is
 * fetched from the SIM journal through the `/api` proxy, as everything else is. `pnpm dev` and `pnpm build` never read
 * this file, so his journal's page is untouched by it. And the SIM page's policy in place of his page's (SEC-1,
 * D-1060): it is framed by his window, on another loopback port.
 *
 * **Its dependency cache is its own, one per port** (GATE 4b session 4): this Vite runs beside the shard's first one, and
 * in the shared `.vite` it rebuilt the files the first was serving from. The page then got «504 Outdated Optimize Dep»
 * and stayed blank.
 */
const simClock = (): Plugin => ({ name: 'hamrah-sim-clock', transformIndexHtml: (html) => withBrowserClock(html) })

const isPagePolicy = (plugin: PluginOption): boolean =>
  typeof plugin === 'object' && plugin !== null && 'name' in plugin && plugin.name === PAGE_POLICY_PLUGIN
const cacheDir = fileURLToPath(new URL(`./node_modules/.vite-sim-${process.env.HAMRAH_WEB_PORT ?? 'default'}`, import.meta.url))
const work = { ...base, plugins: (base.plugins ?? []).filter((plugin) => !isPagePolicy(plugin)) }

export default mergeConfig(work, { cacheDir, plugins: [simClock(), pagePolicyHeaders('SIM')] })

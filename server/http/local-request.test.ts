import { describe, expect, it } from 'vitest'

import { hostnameOf, refusalOf, type Reach, type RequestFacts } from './local-request.ts'

/**
 * **The journal's request rule, case by case** (SEC-1, D-1059). Pure: the facts a request carries in, a refusal or
 * none out. `local-request.integration.test.ts` drives the same rule through the app; this is every branch of it.
 */
const HIS = '127.0.0.1:8787'

const facts = (overrides: Partial<RequestFacts>): RequestFacts => ({
  method: 'POST', path: '/api/cards', host: HIS, fetchSite: null, origin: null, ...overrides,
})

const ruled = (overrides: Partial<RequestFacts>, reach: Reach = 'writes-and-api') => refusalOf(facts(overrides), reach)

describe('rule 1 — the Host names this machine, for reads too', () => {
  it.each([
    ['127.0.0.1:8787'], ['127.0.0.1'], ['localhost:5173'], ['LOCALHOST'], ['LocalHost:8787'], ['[::1]:8787'], ['[::1]'],
  ])('%s is this machine', (host) => {
    expect(ruled({ host, method: 'GET', path: '/api/health' })).toBeNull()
  })

  it.each([
    ['evil.example:8787'], ['evil.example'], ['127.0.0.1.evil.example:8787'], ['localhost.evil.example'], ['192.168.1.5:8787'],
    ['[::2]:8787'], ['0.0.0.0:8787'], [''], [null],
  ])('%s is refused — a rebound name, a LAN address, none at all', (host) => {
    expect(ruled({ host, method: 'GET', path: '/api/health' })).toBe('host')
    expect(ruled({ host, method: 'GET', path: '/' })).toBe('host')
    expect(ruled({ host, fetchSite: 'same-origin' })).toBe('host') // the Host is read first, whatever else is said
  })

  it('reads a name through its port and its brackets', () => {
    expect(hostnameOf('127.0.0.1:8787')).toBe('127.0.0.1')
    expect(hostnameOf('[::1]:8787')).toBe('[::1]')
    expect(hostnameOf('localhost')).toBe('localhost')
    expect(hostnameOf('')).toBeNull()
    expect(hostnameOf(null)).toBeNull()
  })
})

describe('rule 2 — his own page, by the browser’s own word', () => {
  it.each([['same-origin'], ['none'], ['Same-Origin']])('Sec-Fetch-Site %s passes', (fetchSite) => {
    expect(ruled({ fetchSite })).toBeNull()
  })

  it.each([['cross-site'], ['same-site']])('Sec-Fetch-Site %s is refused — another site, or this machine on another port', (fetchSite) => {
    expect(ruled({ fetchSite })).toBe('cross-site')
  })

  it('takes Sec-Fetch-Site over Origin: the browser sets both, and its word on the site is the one read', () => {
    expect(ruled({ fetchSite: 'cross-site', origin: `http://${HIS}` })).toBe('cross-site')
  })

  it('without it, Origin must be this very origin', () => {
    expect(ruled({ origin: `http://${HIS}` })).toBeNull()
    expect(ruled({ origin: 'HTTP://127.0.0.1:8787' })).toBeNull()
    expect(ruled({ origin: 'https://evil.example' })).toBe('cross-site')
    expect(ruled({ origin: 'http://127.0.0.1:5173' })).toBe('cross-site') // this machine, another port: another origin
    expect(ruled({ origin: 'https://127.0.0.1:8787' })).toBe('cross-site')
    expect(ruled({ origin: 'null' })).toBe('cross-site') // a sandboxed frame, a file, a redirect across sites
  })

  it('with neither header it is not a page’s request: rule 1 alone admits it (his ruling Q1)', () => {
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE', 'GET']) expect(ruled({ method })).toBeNull()
    expect(ruled({ method: 'POST', host: 'evil.example:8787' })).toBe('host')
  })
})

describe('where rule 2 reaches (his ruling Q2): every write, and every /api request', () => {
  const crossSite = { fetchSite: 'cross-site' } as const

  it.each([['POST'], ['PUT'], ['PATCH'], ['DELETE'], ['OPTIONS'], ['post']])('%s anywhere, cross-site, is refused', (method) => {
    expect(ruled({ ...crossSite, method, path: '/api/cards/1/images' })).toBe('cross-site')
    expect(ruled({ ...crossSite, method, path: '/' })).toBe('cross-site')
    expect(ruled({ ...crossSite, method, path: '/media/x.png' })).toBe('cross-site')
  })

  it.each([['GET'], ['HEAD']])('%s under /api, cross-site, is refused — the GETs that write are among them', (method) => {
    for (const path of ['/api', '/api/terminal/day-sync', '/api/checklist', '/api/sim-engine', '/api/health']) {
      expect(ruled({ ...crossSite, method, path })).toBe('cross-site')
    }
  })

  it.each([['GET'], ['HEAD']])('%s of a page or a screenshot stays open to a link from another site', (method) => {
    for (const path of ['/', '/index.html', '/assets/index.js', '/media/a/b.png', '/apiary']) {
      expect(ruled({ ...crossSite, method, path })).toBeNull()
    }
  })

  it('at its widest (the reveals, the simulator) it reaches every method', () => {
    expect(ruled({ ...crossSite, method: 'GET', path: '/' }, 'every')).toBe('cross-site')
    expect(ruled({ fetchSite: 'same-origin', method: 'GET', path: '/' }, 'every')).toBeNull()
    expect(ruled({ method: 'GET', path: '/' }, 'every')).toBeNull()
  })
})

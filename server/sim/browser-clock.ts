import { clockAt } from '../../shared/sim/clock.ts'

/**
 * **The SIM page's clock**: the same move as `sim-time.ts`, in the browser (D-735, scope-warden condition 2).
 *
 * The client reads the time in about twenty-five places and has no seam, so the SIM page — and only it: the SIM
 * instance serves this script, and puts its tag first in the page's head — replaces `Date.now()` and the no-argument
 * `new Date()` before the app's own code runs, as Playwright's `page.clock` does for the e2e suite. WORK's page is
 * byte-identical (a test holds it). No client source changes.
 *
 * - **Read before the app**: a synchronous request for `/api/sim/clock`, so the first render is already on the played
 *   day. One that fails leaves the page on a plain sentence rather than on his real date.
 * - **Followed once a second** (the browser has no D-386; its timers are its own), and at once after a control: the
 *   transport bar hands the answer to `window.__hamrahSim.follow`.
 * - **One formula**: `clockAt`'s own source, so the page, the server and the replay cannot compute different T's.
 * - It says what it is on `window.__hamrahSim` — `{ instance: 'SIM', clock, follow }` — and announces each new clock
 *   as a `hamrah-sim-clock` event, which is all the client knows of SIM.
 */
export function browserClockScript(): string {
  return `(function () {
  'use strict';
  var clockAt = ${clockAt.toString()};
  var RealDate = Date;
  var current = null;
  function follow(clock) {
    current = clock;
    window.__hamrahSim.clock = clock;
    window.dispatchEvent(new CustomEvent('hamrah-sim-clock', { detail: clock }));
  }
  var request = new XMLHttpRequest();
  request.open('GET', '/api/sim/clock', false);
  request.send();
  if (request.status !== 200) {
    // Before the app, so before its locale: both languages (FARSI_COPY_REVIEW §83, PROPOSED).
    document.documentElement.textContent = 'ساعت شبیه‌ساز جواب نداد (' + request.status + ') — آن را با pnpm sim راه‌اندازی کنید. · The simulator\\u2019s clock did not answer (' + request.status + ') — start it with pnpm sim.';
    throw new Error('hamrah SIM: no clock');
  }
  window.__hamrahSim = { instance: 'SIM', clock: null, follow: follow };
  function simNow() {
    return (clockAt(current.anchor, RealDate.now()) - current.broker_offset_minutes * 60) * 1000;
  }
  window.Date = new Proxy(RealDate, {
    construct: function (target, args, newTarget) {
      return Reflect.construct(target, args.length === 0 ? [simNow()] : args, newTarget);
    },
    apply: function () { return new RealDate(simNow()).toString(); },
    get: function (target, property, receiver) {
      return property === 'now' ? simNow : Reflect.get(target, property, receiver);
    }
  });
  follow(JSON.parse(request.responseText));
  setInterval(function () {
    fetch('/api/sim/clock').then(function (response) { return response.ok ? response.json() : null; })
      .then(function (clock) { if (clock !== null) follow(clock); }, function () {});
  }, 1000);
})();
`
}

/** The tag the SIM instance puts first in the page's `<head>`. */
export const BROWSER_CLOCK_PATH = '/api/sim/browser-clock.js'
export const BROWSER_CLOCK_TAG = `<script src="${BROWSER_CLOCK_PATH}"></script>`

/** The page with the clock's tag first in its head — or unchanged, when it has no head to put it in (then refused by the caller). */
export function withBrowserClock(html: string): string {
  return html.replace(/<head>/i, (head) => `${head}\n    ${BROWSER_CLOCK_TAG}`)
}

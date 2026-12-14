// Playwright test for Focus Timer: start/pause/reset, phase changes with a
// fake clock, the daily count, 390/320 px light/dark, reduced motion, offline.
// Run: NODE_PATH=<dir with node_modules/playwright> [E2E_CHROME=<chromium>] node tests/e2e-focus-timer.js [outDir]
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
const { chromium } = require('playwright');

const ROOT = path.join(__dirname, '..');
const OUT = process.argv[2] || path.join(ROOT, 'tests', 'out-focus-timer');
const SHOTS = path.join(OUT, 'shots');
let PORT = +process.env.E2E_PORT || 8700 + Math.floor(Math.random() * 100);
if (PORT === 8765) PORT = 8766;
const BASE = `http://127.0.0.1:${PORT}/${path.basename(ROOT)}/`;
const APP = BASE + 'apps/focus-timer/';
const BG = { light: 'rgb(235, 235, 232)', dark: 'rgb(18, 18, 18)' };
let failures = 0;
function check(ok, msg) {
  console.log((ok ? 'PASS ' : 'FAIL ') + msg);
  if (!ok) failures++;
}

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const server = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1',
    '--directory', path.dirname(ROOT)], { stdio: 'ignore' });
  process.on('exit', () => server.kill());
  await new Promise((r) => setTimeout(r, 800));
  const browser = await chromium.launch(process.env.E2E_CHROME ? { executablePath: process.env.E2E_CHROME } : {});
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 }, hasTouch: true, colorScheme: 'light', reducedMotion: 'reduce'
  });
  // Move the app's clock without waiting: setInterval still runs on real time,
  // so this checks timestamp-based timekeeping, not tick counting.
  await context.addInitScript(() => {
    const realNow = Date.now.bind(Date);
    let offset = 0;
    Date.now = () => realNow() + offset;
    window.__addTime = (ms) => { offset += ms; };
  });
  const page = await context.newPage();
  const errors = [], requested = new Set();
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  context.on('request', (r) => requested.add(r.url()));

  for (let i = 0; i < 20; i++) {
    const res = await page.goto(BASE).catch(() => null);
    if (res && res.ok()) break;
    await new Promise((r) => setTimeout(r, 250));
  }
  await page.waitForFunction(() => (document.getElementById('offline-status') || { textContent: '' }).textContent.includes('Ready'), null, { timeout: 15000 });
  check(await page.locator('a[href*="_template"]').count() === 0, 'home does not link to _template');

  await page.goto(APP);
  await page.waitForSelector('#start');
  await page.waitForFunction(() => (document.getElementById('offline-status') || { textContent: '' }).textContent.includes('Ready'), null, { timeout: 15000 });
  check(await page.getAttribute('meta[http-equiv="Content-Security-Policy"]', 'content').then((c) => /connect-src 'none'/.test(c)), 'app CSP blocks every connection');
  check(await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches), 'reduced motion is on for the test browser');
  check(await page.textContent('#time') === '25:00' && await page.textContent('#phase') === 'Focus', 'starts at 25:00 focus');
  check(await page.getAttribute('#time', 'role') === 'timer' && await page.getAttribute('#time', 'aria-live') === 'off', 'countdown is a timer, not a live region');
  check(await page.getAttribute('#status', 'role') === 'status' && await page.getAttribute('#rounds', 'aria-live') === 'polite', 'phase changes and the count are announced');
  check(await page.getAttribute('#start', 'aria-label') === 'Start the focus timer' && await page.getAttribute('.bar .exit', 'aria-label') === 'Exit to menu', 'controls have aria labels');
  check(await page.isDisabled('#pause') && !(await page.isDisabled('#start')), 'Start is ready and Pause is idle');

  for (const theme of ['light', 'dark']) {
    await page.evaluate((t) => localStorage.setItem('ca.theme.v1', t), theme);
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto(APP);
      const fit = await page.evaluate(() => ({
        sw: document.documentElement.scrollWidth,
        theme: document.documentElement.getAttribute('data-theme'),
        bg: getComputedStyle(document.body).backgroundColor,
        right: Math.max(...[...document.querySelectorAll('.bar .btn, .starter .btn, .app-foot a, .timer-art')].map((x) => x.getBoundingClientRect().right)),
        small: [...document.querySelectorAll('.bar .btn, .starter .btn, .app-foot a')].filter((x) => x.getBoundingClientRect().height < 44).length
      }));
      check(fit.theme === theme && fit.bg === BG[theme] && fit.sw <= width && fit.right <= width && fit.small === 0,
        `${theme} ${width}px: theme, no sideways scroll, 44 px controls (${fit.sw}, ${fit.right})`);
      await page.screenshot({ path: path.join(SHOTS, `app-${theme}-${width}.png`), fullPage: true });
    }
  }

  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => localStorage.removeItem('ca.focus-timer.v1'));
  await page.goto(APP);
  await page.click('#start');
  await page.evaluate(() => window.__addTime(1000));
  await page.waitForFunction(() => document.getElementById('time').textContent === '24:59', null, { timeout: 5000 });
  check(true, 'Start counts down from timestamps');

  await page.click('#pause');
  const paused = await page.textContent('#time');
  await page.evaluate(() => window.__addTime(60000));
  await page.waitForTimeout(500);
  check(await page.textContent('#time') === paused && paused === '24:59', 'Pause holds the shown time while the clock moves');

  await page.click('#start');
  await page.evaluate(() => window.__addTime(24 * 60 * 1000 + 59 * 1000));
  await page.waitForFunction(() => document.getElementById('phase').textContent === 'Break' && document.getElementById('time').textContent === '05:00', null, { timeout: 5000 });
  check(await page.textContent('#rounds') === 'Focus rounds today: 1', 'finishing focus starts the break and counts one round');
  check(await page.evaluate(() => JSON.parse(localStorage.getItem('ca.focus-timer.v1')).count) === 1, 'the daily count is in localStorage');

  await page.evaluate(() => window.__addTime(5 * 60 * 1000));
  await page.waitForFunction(() => document.getElementById('phase').textContent === 'Focus' && document.getElementById('time').textContent === '25:00', null, { timeout: 5000 });
  check(await page.textContent('#rounds') === 'Focus rounds today: 1', 'the break repeats back to focus without adding a round');

  await page.click('#reset');
  check(await page.textContent('#time') === '25:00' && await page.textContent('#phase') === 'Focus' && !(await page.isDisabled('#start')),
    'Reset returns to a fresh focus round');
  check(await page.textContent('#rounds') === 'Focus rounds today: 1', 'Reset keeps today\'s completed rounds');

  await page.reload();
  check(await page.textContent('#rounds') === 'Focus rounds today: 1', 'the count survives a reload');
  await page.evaluate(() => window.__addTime(24 * 60 * 60 * 1000));
  await page.waitForFunction(() => document.getElementById('rounds').textContent === 'Focus rounds today: 0', null, { timeout: 5000 });
  check(true, 'a new day resets the count');
  await page.reload();
  check(await page.textContent('#rounds') === 'Focus rounds today: 0', 'the fresh count is what the next load shows');

  await page.waitForFunction(() => (document.getElementById('offline-status') || { textContent: '' }).textContent.includes('Ready'), null, { timeout: 15000 });
  await context.setOffline(true);
  await page.reload();
  await page.waitForSelector('#start');
  check(await page.textContent('#time') === '25:00', 'offline: the app opens with the timer');
  await page.click('#start');
  await page.evaluate(() => window.__addTime(1000));
  await page.waitForFunction(() => document.getElementById('time').textContent === '24:59', null, { timeout: 5000 });
  check(true, 'offline: Start and the countdown still work');
  await context.setOffline(false);

  const external = [...requested].filter((u) => !u.startsWith(`http://127.0.0.1:${PORT}/`));
  check(external.length === 0, 'no external requests' + (external.length ? ': ' + external : ''));
  check(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));

  await browser.close();
  server.kill();
  console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed');
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
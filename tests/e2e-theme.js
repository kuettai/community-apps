// Browser test for the Auto / Light / Dark switch on the shell pages.
// Run: NODE_PATH=<dir with node_modules/playwright> [E2E_CHROME=<chromium>] node tests/e2e-theme.js [outDir]
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
const { chromium } = require('playwright');

const ROOT = path.join(__dirname, '..');
const OUT = process.argv[2] || path.join(ROOT, 'tests', 'out-theme');
let PORT = +process.env.E2E_PORT || 8700 + Math.floor(Math.random() * 100);
if (PORT === 8765) PORT = 8766;
const BASE = `http://127.0.0.1:${PORT}/${path.basename(ROOT)}/`;
const PAGES = ['', 'whatsnew/'];
const BG = { light: 'rgb(235, 235, 232)', dark: 'rgb(18, 18, 18)' };
const META = { light: '#ebebe8', dark: '#121212' };
let failures = 0;
function check(ok, msg) {
  console.log((ok ? 'PASS ' : 'FAIL ') + msg);
  if (!ok) failures++;
}
const EARLY = `new MutationObserver(function (m, o) {
  if (document.body) { window.__early = document.documentElement.getAttribute('data-theme') || 'none'; o.disconnect(); }
}).observe(document, { childList: true, subtree: true });`;

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const server = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1',
    '--directory', path.dirname(ROOT)], { stdio: 'ignore' });
  process.on('exit', () => server.kill());
  await new Promise((r) => setTimeout(r, 800));
  const browser = await chromium.launch(process.env.E2E_CHROME ? { executablePath: process.env.E2E_CHROME } : {});
  const errors = [];
  async function newPage(scheme, width) {
    const context = await browser.newContext({ viewport: { width: width || 390, height: 844 }, colorScheme: scheme });
    await context.addInitScript(EARLY);
    const page = await context.newPage();
    page.on('pageerror', (e) => errors.push(String(e)));
    return { context, page };
  }
  const state = (page) => page.evaluate(() => ({
    theme: document.documentElement.getAttribute('data-theme'),
    choice: document.documentElement.getAttribute('data-theme-choice'),
    early: window.__early,
    bg: getComputedStyle(document.body).backgroundColor,
    metas: [...document.querySelectorAll('meta[name="theme-color"]')].map((m) => m.content)
  }));
  const go = async (page, p) => {
    for (let i = 0; i < 20; i++) {
      const res = await page.goto(BASE + p).catch(() => null);
      if (res && res.ok()) break;
      await new Promise((r) => setTimeout(r, 250));
    }
    await page.waitForLoadState('load');
  };
  async function allPages(page, want, label) {
    const bad = [];
    for (const p of PAGES) {
      await go(page, p);
      const s = await state(page);
      if (s.theme !== want || s.early !== want || s.bg !== BG[want] || !s.metas.every((m) => m === META[want])) bad.push(`${p || 'home'} ${JSON.stringify(s)}`);
    }
    check(bad.length === 0, `${label}: every page is ${want} from first paint` + (bad.length ? ': ' + bad.join(' | ') : ''));
  }

  let { context, page } = await newPage('light');
  await go(page, '');
  let s = await state(page);
  check(s.choice === 'auto' && s.theme === 'light' && await page.getAttribute('[data-theme-set="auto"]', 'aria-pressed') === 'true',
    'Auto is the default and follows a light system');
  check(await page.locator('[data-theme-switch][role="group"][aria-label="Theme"] button[data-theme-set]').count() === 3, 'theme switch has three labelled buttons');
  await page.click('[data-theme-set="dark"]');
  s = await state(page);
  check(s.theme === 'dark' && s.bg === BG.dark && await page.getAttribute('[data-theme-set="dark"]', 'aria-pressed') === 'true' &&
    await page.evaluate(() => localStorage.getItem('ca.theme.v1')) === 'dark', 'Dark applies and is saved');
  await allPages(page, 'dark', 'Dark on a light system');
  await go(page, '');
  await page.reload();
  s = await state(page);
  check(s.theme === 'dark' && s.early === 'dark', 'Dark survives reload and is set before the body');
  await page.locator('footer').screenshot({ path: path.join(OUT, 'footer-dark.png') });
  await page.focus('[data-theme-set="auto"]');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  s = await state(page);
  check(s.choice === 'light' && s.theme === 'light' && await page.evaluate(() => document.activeElement.getAttribute('data-theme-set')) === 'light',
    'keyboard can choose Light');
  await context.close();

  ({ context, page } = await newPage('dark'));
  await go(page, '');
  s = await state(page);
  check(s.theme === 'dark' && s.choice === 'auto' && s.early === 'dark', 'Auto is dark on a dark system from first paint');
  await page.click('[data-theme-set="light"]');
  await allPages(page, 'light', 'Light on a dark system');
  await go(page, '');
  await page.click('[data-theme-set="auto"]');
  check((await state(page)).theme === 'dark' && await page.evaluate(() => localStorage.getItem('ca.theme.v1')) === null, 'back to Auto clears the saved choice');
  await page.emulateMedia({ colorScheme: 'light' });
  await page.waitForTimeout(100);
  check((await state(page)).theme === 'light', 'Auto follows a system change to light');
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.waitForTimeout(100);
  check((await state(page)).theme === 'dark', 'Auto follows a system change to dark');
  await context.close();

  ({ context, page } = await newPage('light', 320));
  await go(page, '');
  const fit = await page.evaluate(() => {
    const r = document.querySelector('[data-theme-switch]').getBoundingClientRect();
    return { l: r.left, r: r.right, sw: document.documentElement.scrollWidth,
      h: Math.min(...[...document.querySelectorAll('[data-theme-set]')].map((b) => b.getBoundingClientRect().height)) };
  });
  check(fit.l >= 0 && fit.r <= 320 && fit.sw <= 320 && fit.h >= 44, `320 px: switch fits with 44 px targets (${Math.round(fit.l)}-${Math.round(fit.r)}, ${fit.h}px)`);
  await page.locator('footer').screenshot({ path: path.join(OUT, 'footer-320.png') });
  await context.close();

  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  check(sw.includes("'./js/theme.js'"), 'theme script is precached');
  check(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
  server.kill();
  console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed');
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
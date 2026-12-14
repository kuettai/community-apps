// Browser test for the What's new page, its update card, and the footer version link.
// Run: NODE_PATH=<dir with node_modules/playwright> [E2E_CHROME=<chromium>] node tests/e2e-whatsnew.js [outDir]
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
const { chromium } = require('playwright');
const C = require('../js/changelog.js');

const ROOT = path.join(__dirname, '..');
const OUT = process.argv[2] || path.join(ROOT, 'tests', 'out-whatsnew');
let PORT = +process.env.E2E_PORT || 8700 + Math.floor(Math.random() * 100);
if (PORT === 8765) PORT = 8766;
const BASE = `http://127.0.0.1:${PORT}/${path.basename(ROOT)}/`;
const CV = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8').match(/CACHE_VERSION = '([^']+)'/)[1];
let failures = 0;
function check(ok, msg) {
  console.log((ok ? 'PASS ' : 'FAIL ') + msg);
  if (!ok) failures++;
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const server = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1', '--directory', path.dirname(ROOT)], { stdio: 'ignore' });
  process.on('exit', () => server.kill());
  await new Promise((r) => setTimeout(r, 800));
  const browser = await chromium.launch(process.env.E2E_CHROME ? { executablePath: process.env.E2E_CHROME } : {});
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

  for (let i = 0; i < 20; i++) {
    const res = await page.goto(BASE).catch(() => null);
    if (res && res.ok()) break;
    await new Promise((r) => setTimeout(r, 250));
  }
  await page.waitForFunction(() => (document.getElementById('offline-status') || { textContent: '' }).textContent.includes('Ready'), null, { timeout: 15000 });
  await page.waitForFunction(() => /Version v/.test(document.getElementById('app-version').textContent), null, { timeout: 10000 });
  check(!(await page.isVisible('#wn-card')), 'first visit: no What’s new card');
  check(await page.evaluate(() => localStorage.getItem('ca.whatsnew.seen')) === CV, 'first visit records the shell version');
  const link = await page.$eval('#app-version', (e) => ({ tag: e.tagName, href: e.getAttribute('href'), text: e.textContent }));
  check(link.tag === 'A' && link.href === 'whatsnew/' && link.text === 'Version ' + CV, 'footer version links to What’s new');

  await page.click('#app-version');
  await page.waitForSelector('#wn section');
  check(!(await page.isVisible('#wn-empty')) && (await page.locator('#wn section').count()) === C.list.length && C.list.length > 0,
    'What’s new lists the release entries');
  check(await page.evaluate(() => document.documentElement.scrollWidth <= 390), 'page fits 390 px');
  await page.screenshot({ path: path.join(OUT, 'whatsnew-light-390.png'), fullPage: true });

  await page.goto(BASE);
  await page.evaluate(() => { localStorage.setItem('ca.whatsnew.seen', 'v0.0.1'); localStorage.setItem('ca.theme.v1', 'dark'); });
  await page.setViewportSize({ width: 320, height: 640 });
  await page.reload();
  check(await page.isVisible('#wn-card'), 'a release newer than the seen version shows the update card');
  check(await page.evaluate(() => document.documentElement.scrollWidth <= 320), 'home fits 320 px in dark mode');
  await page.goto(BASE + 'whatsnew/');
  await page.waitForSelector('#wn section');
  check(await page.evaluate(() => document.documentElement.scrollWidth <= 320), 'What’s new fits 320 px in dark mode');
  await page.screenshot({ path: path.join(OUT, 'whatsnew-dark-320.png'), fullPage: true });

  server.kill();
  await new Promise((r) => setTimeout(r, 300));
  await context.setOffline(true);
  let ok = false;
  try { await page.goto(BASE + 'whatsnew/'); await page.waitForSelector('#wn section', { timeout: 5000 }); ok = true; } catch (e) { /* reported below */ }
  check(ok, 'offline: What’s new loads from the cache');
  const real = errors.filter((e) => !/ERR_INTERNET_DISCONNECTED|Failed to load resource/.test(e));
  check(real.length === 0, 'no page errors' + (real.length ? ': ' + real.join(' | ') : ''));
  await browser.close();
  console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed');
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
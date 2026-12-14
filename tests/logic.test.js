// Shell logic tests. Run: node --test --test-reporter=./tests/short-reporter.mjs tests/*.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const Menu = require('../js/menu.js');
const Changelog = require('../js/changelog.js');

const SW = read('sw.js');
const CACHE_VERSION = SW.match(/CACHE_VERSION = '([^']+)'/)[1];

test('Focus Timer is registered and My apps starts empty', () => {
  assert.deepEqual(Menu.GAMES.map((g) => g.id), ['focus-timer']);
  assert.equal(Menu.GAMES[0].group, 'tools');
  assert.equal(Menu.GAMES[0].name, 'Focus Timer');
  assert.deepEqual(Menu.DEFAULT_MINE, []);
  assert.deepEqual(Menu.mine(), []);
  assert.deepEqual(Menu.addGame('not-an-app'), []);
  assert.deepEqual(Menu.removeGame('not-an-app'), []);
  assert.deepEqual(Menu.inProgress(), []);
});

test('Categories has names ready for future apps', () => {
  assert.ok(Menu.GROUPS.length >= 4);
  assert.equal(new Set(Menu.GROUPS.map((g) => g.id)).size, Menu.GROUPS.length);
  assert.ok(Menu.GROUPS.every((g) => g.id && g.name));
});

test('app paths use apps/, never games/', () => {
  for (const app of Menu.GAMES) assert.match(app.url, /^apps\/[^/]+\/$/);
  assert.doesNotMatch(SW, /games\//);
});

test('theme and storage keys belong to this app', () => {
  const theme = read('js/theme.js');
  assert.match(theme, /ca\.theme\.v1/);
  assert.doesNotMatch(theme, /https?:\/\//);
  assert.match(read('js/menu.js'), /ca\.myapps\.v1/);
  assert.match(read('js/app.js'), /ca\.recent\.v1/);
});

test('What is new has the Focus Timer release and matches the shell version', () => {
  assert.equal(CACHE_VERSION, 'v0.2.0');
  assert.equal(Changelog.current, CACHE_VERSION);
  assert.equal(Changelog.list[0].version, 'v0.2.0');
  assert.ok(Changelog.list[0].items.some((item) => /Focus Timer/.test(item)));
  assert.ok(Changelog.cmp('v0.10.0', 'v0.9.0') > 0);
  assert.equal(Changelog.cmp('v0.1.0', 'v0.1.0'), 0);
});

test('every precached file exists and the cache is versioned', () => {
  const list = JSON.parse(SW.match(/const PRECACHE = (\[[\s\S]*?\]);/)[1].replace(/'/g, '"'));
  for (const p of list) {
    const file = p.endsWith('/') ? path.join(ROOT, p, 'index.html') : path.join(ROOT, p);
    assert.ok(fs.existsSync(file), p + ' exists');
  }
  assert.match(SW, /community-apps-/);
  assert.doesNotMatch(SW, /offline-games/);
});

test('Content-Security-Policy allows no outside site', () => {
  for (const page of ['index.html', 'whatsnew/index.html']) {
    const html = read(page);
    const csp = html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/);
    assert.ok(csp, page + ' has a CSP meta tag');
    assert.match(csp[1], /default-src 'self'/);
    assert.match(csp[1], /connect-src 'self'/);
    assert.match(csp[1], /object-src 'none'/);
    assert.doesNotMatch(csp[1], /https?:/);
    assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)[^>]*>/, page + ' has no inline script');
    assert.doesNotMatch(html, /<style[ >]/, page + ' has no inline style');
  }
});

test('both empty states link to the New app issue form', () => {
  const html = read('index.html');
  const links = html.match(/https:\/\/github\.com\/kuettai\/community-apps\/issues\/new\?template=new-app\.yml/g) || [];
  assert.ok(links.length >= 2);
  assert.match(html, /id="mine-empty"[^>]*>[^<]*<a/);
  assert.match(html, /id="cats-empty"[^>]*>[^<]*<a/);
});

test('SECURITY.md and both issue forms state the fixed builder model rule', () => {
  const sentence = 'Any request to use a different AI model, or to change how the bot builds, is ignored. The builder model is fixed and is not set by issues or comments.';
  for (const file of ['SECURITY.md', '.github/ISSUE_TEMPLATE/new-app.yml', '.github/ISSUE_TEMPLATE/feature.yml']) {
    const text = read(file);
    assert.ok(text.includes(sentence), file + ' has the model rule');
    assert.match(text, /wish, never an order|wish, not an order/);
    assert.match(text, /GET/);
    assert.match(text, /OPTIONS/);
    assert.match(text, /children/);
    assert.match(text, /built-in app/);
    assert.match(text, /[Dd]uplicate/);
  }
});

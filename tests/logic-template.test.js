// Starter logic and the optional data helper, plus the rule that the template
// is a builder tool: no menu entry and no service-worker precache entry.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const L = require('../apps/_template/logic.js');
const Data = require('../apps/_template/data.js');
const Menu = require('../js/menu.js');

const ROOT = path.join(__dirname, '..');
const SW = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');

function fakeStorage(seed) {
  const m = new Map(Object.entries(seed || {}));
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k)
  };
}
const response = (status, body, headers) => ({
  ok: status >= 200 && status < 300,
  status,
  headers: { get: (k) => (headers || {})[k] || null },
  json: async () => body
});

test('template logic: create, increment, reset, and safe load', () => {
  const st = L.create();
  assert.deepEqual(st, { count: 0 });
  assert.equal(L.increment(st), 1);
  assert.equal(L.increment(st, 4), 5);
  assert.equal(L.increment(st, 0), 6, 'a bad step adds one');
  assert.equal(L.reset(st), 0);
  assert.deepEqual(L.normalize({ count: 12 }), { count: 12 });
  assert.deepEqual(L.normalize({ count: -3 }), { count: 0 });
  assert.deepEqual(L.normalize({ count: 'nope' }), { count: 0 });
  assert.deepEqual(L.normalize(null), { count: 0 });
});

test('data helper refuses every method except GET before it prompts or fetches', () => {
  let calls = 0;
  const storage = fakeStorage();
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'post']) {
    assert.throws(() => Data.get('https://example.org/data', {
      method, storage, confirm: () => { calls++; return true; }, fetch: () => { calls++; }
    }), /Only GET is allowed/);
  }
  assert.equal(calls, 0);
});

test('consent prompt appears once and the exact question names the site', () => {
  const storage = fakeStorage();
  const asked = [];
  const opts = { storage, now: 0, confirm: (msg) => { asked.push(msg); return true; } };
  assert.equal(Data.askConsent('example.org', opts), true);
  assert.equal(Data.askConsent('example.org', opts), true);
  assert.equal(asked.length, 1);
  assert.equal(asked[0], 'This app pulls free, keyless data from example.org. Do you want to proceed?');

  const noStore = fakeStorage();
  let noAsks = 0;
  const no = { storage: noStore, now: 0, confirm: () => { noAsks++; return false; } };
  assert.equal(Data.askConsent('example.org', no), false);
  assert.equal(Data.askConsent('example.org', no), false);
  assert.equal(noAsks, 1);
});

test('a no to consent keeps the app on its stored copy and never fetches', async () => {
  const storage = fakeStorage({
    'ca.template.consent.v1': JSON.stringify({ answer: 'no' }),
    'ca.template.data.v1': JSON.stringify({ data: { value: 7 }, updated: '2026-01-01T00:00:00.000Z' })
  });
  let calls = 0;
  const res = await Data.get('https://example.org/data', {
    storage, fetch: () => { calls++; return response(200, { value: 8 }); }
  });
  assert.equal(res.consent, false);
  assert.deepEqual(res.data, { value: 7 });
  assert.equal(res.updated, '2026-01-01T00:00:00.000Z');
  assert.equal(calls, 0);
});

test('a successful GET caches the copy with a last-updated time', async () => {
  const storage = fakeStorage();
  const res = await Data.get('https://example.org/data', {
    storage, site: 'example.org', now: 1000, confirm: () => true,
    fetch: async () => response(200, { value: 42 })
  });
  assert.equal(res.ok, true);
  assert.deepEqual(res.data, { value: 42 });
  assert.equal(res.updated, '1970-01-01T00:00:01.000Z');
  const saved = JSON.parse(storage.getItem(Data.DEFAULTS.cacheKey));
  assert.deepEqual(saved, { data: { value: 42 }, updated: '1970-01-01T00:00:01.000Z' });
});

test('HTTP 429 backs off and later calls stay on the cached copy', async () => {
  const storage = fakeStorage();
  let calls = 0;
  const opts = {
    storage, site: 'example.org', now: 1000, confirm: () => true,
    fetch: () => { calls++; return response(429, null, { 'Retry-After': '120' }); }
  };
  const first = await Data.get('https://example.org/data', opts);
  assert.equal(first.status, 429);
  assert.equal(first.retryAfterMs, 120000);
  const second = await Data.get('https://example.org/data', opts);
  assert.equal(second.backoff, true);
  assert.equal(second.retryAfterMs, 120000);
  assert.equal(calls, 1, 'the second call does not fetch');
});

test('template is not a menu app and is not precached', () => {
  assert.ok(!Menu.GAMES.some((g) => g.id === '_template'));
  const list = JSON.parse(SW.match(/const PRECACHE = (\[[\s\S]*?\]);/)[1].replace(/'/g, '"'));
  assert.ok(!list.some((p) => p.includes('_template')), 'sw.js skips _template');
});

test('template page has the default CSP, no inline code, and a one-site example', () => {
  const html = fs.readFileSync(path.join(ROOT, 'apps/_template/index.html'), 'utf8');
  const csp = html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/);
  assert.ok(csp, 'CSP meta is present');
  assert.match(csp[1], /connect-src 'none'/);
  assert.doesNotMatch(csp[1], /https?:/);
  assert.match(html, /connect-src https:\/\/api\.example\.org/);
  assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)[^>]*>/, 'no inline script');
  assert.doesNotMatch(html, /<style[ >]/, 'no inline style');
});
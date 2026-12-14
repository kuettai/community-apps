// Focus Timer logic: the timestamp state machine and the daily round count.
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../apps/focus-timer/logic.js');

test('create starts idle with a 25 minute focus round', () => {
  const s = L.create();
  assert.deepEqual(s, { phase: 'focus', running: false, endAt: 0, remainingMs: L.FOCUS_MS });
  assert.equal(L.FOCUS_MS, 25 * 60 * 1000);
  assert.equal(L.BREAK_MS, 5 * 60 * 1000);
  assert.equal(L.remaining(s, 123456), L.FOCUS_MS);
});

test('start, pause and resume are based on timestamps, not ticks', () => {
  const s = L.create();
  const t0 = 1000000;
  L.start(s, t0);
  assert.equal(s.running, true);
  assert.equal(s.endAt, t0 + L.FOCUS_MS);
  L.start(s, t0 + 1000);
  assert.equal(s.endAt, t0 + L.FOCUS_MS, 'starting twice does not move the end');

  L.pause(s, t0 + 60000);
  assert.equal(s.running, false);
  assert.equal(s.remainingMs, L.FOCUS_MS - 60000);
  assert.equal(L.remaining(s, t0 + 999999), L.FOCUS_MS - 60000, 'paused time stands still');

  L.start(s, t0 + 120000);
  assert.equal(s.endAt, t0 + 120000 + L.FOCUS_MS - 60000);
  assert.equal(L.remaining(s, t0 + 180000), L.FOCUS_MS - 120000);
});

test('reset returns to a fresh focus round and leaves the day count alone', () => {
  const s = L.create();
  L.start(s, 0);
  L.advance(s, L.FOCUS_MS + 1000);
  assert.equal(s.phase, 'break');
  L.reset(s);
  assert.deepEqual(s, { phase: 'focus', running: false, endAt: 0, remainingMs: L.FOCUS_MS });
});

test('advance moves focus to break and back, counting only focus rounds', () => {
  const s = L.create();
  const t0 = 5000;
  L.start(s, t0);

  let r = L.advance(s, t0 + L.FOCUS_MS - 1);
  assert.equal(r.changed, false);
  assert.equal(s.phase, 'focus');

  r = L.advance(s, t0 + L.FOCUS_MS);
  assert.deepEqual(r, { changed: true, focusCompleted: 1, ended: 'focus' });
  assert.equal(s.phase, 'break');
  assert.equal(L.remaining(s, t0 + L.FOCUS_MS), L.BREAK_MS);

  r = L.advance(s, t0 + L.FOCUS_MS + L.BREAK_MS);
  assert.deepEqual(r, { changed: true, focusCompleted: 0, ended: 'break' });
  assert.equal(s.phase, 'focus');
  assert.equal(L.remaining(s, t0 + L.FOCUS_MS + L.BREAK_MS), L.FOCUS_MS);

  r = L.advance(s, t0 + 2 * L.FOCUS_MS + L.BREAK_MS);
  assert.equal(r.focusCompleted, 1);
  assert.equal(r.ended, 'focus');
});

test('advance catches up after the tab was hidden for several rounds', () => {
  const s = L.create();
  const t0 = 10000;
  L.start(s, t0);
  const now = t0 + 3 * L.FOCUS_MS + 2 * L.BREAK_MS;
  const r = L.advance(s, now);
  assert.equal(r.changed, true);
  assert.equal(r.focusCompleted, 3, 'three focus rounds finished while hidden');
  assert.equal(r.ended, 'focus');
  assert.equal(s.phase, 'break');
  assert.equal(L.remaining(s, now), L.BREAK_MS);
});

test('dayKey uses the local calendar day', () => {
  assert.equal(L.dayKey(new Date(2026, 11, 14, 23, 59).getTime()), '2026-12-14');
  assert.equal(L.dayKey(new Date(2026, 11, 15, 0, 1).getTime()), '2026-12-15');
});

test('normalizeDaily keeps today and resets a new or bad day', () => {
  const today = '2026-12-14';
  assert.deepEqual(L.normalizeDaily({ day: today, count: 3 }, today), { day: today, count: 3 });
  assert.deepEqual(L.normalizeDaily({ day: today, count: '4' }, today), { day: today, count: 4 });
  assert.deepEqual(L.normalizeDaily({ day: today, count: 3 }, '2026-12-15'), { day: '2026-12-15', count: 0 });
  assert.deepEqual(L.normalizeDaily({ day: today, count: -2 }, today), { day: today, count: 0 });
  assert.deepEqual(L.normalizeDaily({ day: today, count: 'nope' }, today), { day: today, count: 0 });
  assert.deepEqual(L.normalizeDaily(null, today), { day: today, count: 0 });
});

test('addRounds adds only positive whole rounds', () => {
  const d = { day: '2026-12-14', count: 1 };
  assert.equal(L.addRounds(d, 2), 3);
  assert.equal(L.addRounds(d, 0), 3);
  assert.equal(L.addRounds(d, 'bad'), 3);
});

test('time choices are the allowed whole minutes and defaults stay 25/5', () => {
  assert.deepEqual(L.WORK_CHOICES, [15, 25, 45, 60]);
  assert.deepEqual(L.BREAK_CHOICES, [5, 10, 15]);
  assert.deepEqual(L.DEFAULT_SETTINGS, { work: 25, break: 5 });
  assert.deepEqual(L.normalizeSettings(null), { work: 25, break: 5 });
  for (const work of L.WORK_CHOICES) {
    for (const brk of L.BREAK_CHOICES) {
      assert.deepEqual(L.normalizeSettings({ work, break: brk }), { work, break: brk });
    }
  }
});

test('saved settings survive a localStorage JSON round trip', () => {
  const saved = JSON.parse(JSON.stringify({ day: '2026-12-14', count: 2, settings: { work: 45, break: 10 } }));
  assert.deepEqual(L.normalizeSettings(saved.settings), { work: 45, break: 10 });
  assert.equal(L.duration('focus', saved.settings), 45 * 60 * 1000);
  assert.equal(L.duration('break', saved.settings), 10 * 60 * 1000);
});

test('changing a time resets the countdown to the chosen focus length', () => {
  const settings = { work: 45, break: 10 };
  const s = L.create(settings);
  assert.equal(s.remainingMs, 45 * 60 * 1000);
  L.start(s, 1000, settings);
  L.advance(s, 1000 + 45 * 60 * 1000, settings);
  assert.equal(s.phase, 'break');
  assert.equal(L.remaining(s, 1000 + 45 * 60 * 1000), 10 * 60 * 1000);
  L.reset(s, { work: 60, break: 15 });
  assert.deepEqual(s, { phase: 'focus', running: false, endAt: 0, remainingMs: 60 * 60 * 1000 });
});

test('bad stored settings fall back to the defaults one field at a time', () => {
  assert.deepEqual(L.normalizeSettings({ work: 7, break: 99 }), { work: 25, break: 5 });
  assert.deepEqual(L.normalizeSettings({ work: '45', break: '10' }), { work: 25, break: 5 });
  assert.deepEqual(L.normalizeSettings({ work: -15, break: 0 }), { work: 25, break: 5 });
  assert.deepEqual(L.normalizeSettings({ work: 45, break: 99 }), { work: 45, break: 5 });
  assert.deepEqual(L.normalizeSettings({ work: 7, break: 15 }), { work: 25, break: 15 });
  assert.deepEqual(L.normalizeSettings({}), { work: 25, break: 5 });
});
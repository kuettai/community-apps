// Focus Timer rules, with no DOM so node --test can require it.
// The countdown uses end timestamps, so a hidden tab never loses time.
(function (root) {
  'use strict';

  var FOCUS_MS = 25 * 60 * 1000;
  var BREAK_MS = 5 * 60 * 1000;

  function create() {
    return { phase: 'focus', running: false, endAt: 0, remainingMs: FOCUS_MS };
  }

  function duration(phase) { return phase === 'break' ? BREAK_MS : FOCUS_MS; }

  function remaining(state, now) {
    if (!state.running) return Math.max(0, state.remainingMs);
    return Math.max(0, state.endAt - now);
  }

  function start(state, now) {
    if (state.running) return state;
    var left = Math.max(0, state.remainingMs);
    if (left <= 0) left = duration(state.phase);
    state.endAt = now + left;
    state.running = true;
    return state;
  }

  function pause(state, now) {
    if (!state.running) return state;
    state.remainingMs = Math.max(0, state.endAt - now);
    state.running = false;
    state.endAt = 0;
    return state;
  }

  function reset(state) {
    state.phase = 'focus';
    state.running = false;
    state.endAt = 0;
    state.remainingMs = FOCUS_MS;
    return state;
  }

  // Settle every phase boundary at or before now. Returns what ended so the
  // UI can chime and count completed focus rounds, even after a long hide.
  function advance(state, now) {
    var result = { changed: false, focusCompleted: 0, ended: null };
    if (!state.running) return result;
    while (state.running && state.endAt <= now) {
      var ended = state.phase;
      if (ended === 'focus') result.focusCompleted++;
      result.ended = ended;
      result.changed = true;
      state.phase = ended === 'focus' ? 'break' : 'focus';
      state.endAt += duration(state.phase);
    }
    state.remainingMs = Math.max(0, state.endAt - now);
    return result;
  }

  // Local calendar day, so the count resets at the user's midnight.
  function dayKey(ts) {
    var d = new Date(ts);
    var m = d.getMonth() + 1, day = d.getDate();
    return d.getFullYear() + '-' + (m < 10 ? '0' : '') + m + '-' + (day < 10 ? '0' : '') + day;
  }

  // Saved data is untrusted: only a whole non-negative count for today survives.
  function normalizeDaily(raw, today) {
    var day = raw && typeof raw.day === 'string' ? raw.day : '';
    var n = raw ? Math.floor(Number(raw.count)) : 0;
    if (!isFinite(n) || n < 0) n = 0;
    if (!today || day !== today) return { day: today || '', count: 0 };
    return { day: day, count: n };
  }

  function addRounds(daily, n) {
    var add = Math.floor(Number(n));
    if (isFinite(add) && add > 0) daily.count += add;
    return daily.count;
  }

  var AppLogic = {
    FOCUS_MS: FOCUS_MS,
    BREAK_MS: BREAK_MS,
    create: create,
    duration: duration,
    remaining: remaining,
    start: start,
    pause: pause,
    reset: reset,
    advance: advance,
    dayKey: dayKey,
    normalizeDaily: normalizeDaily,
    addRounds: addRounds
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = AppLogic;
  else root.AppLogic = AppLogic;
})(typeof window !== 'undefined' ? window : globalThis);
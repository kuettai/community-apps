// Focus Timer rules, with no DOM so node --test can require it.
// The countdown uses end timestamps, so a hidden tab never loses time.
(function (root) {
  'use strict';

  var FOCUS_MS = 25 * 60 * 1000;
  var BREAK_MS = 5 * 60 * 1000;
  var WORK_CHOICES = [15, 25, 45, 60];
  var BREAK_CHOICES = [5, 10, 15];
  var DEFAULT_SETTINGS = { work: 25, break: 5 };

  function create(settings) {
    return { phase: 'focus', running: false, endAt: 0, remainingMs: duration('focus', settings) };
  }

  // Saved settings are untrusted: each value must be one of the offered
  // whole-minute choices, otherwise that value falls back to its default.
  function normalizeSettings(raw) {
    var work = raw ? raw.work : null;
    var brk = raw ? raw.break : null;
    return {
      work: WORK_CHOICES.indexOf(work) >= 0 ? work : DEFAULT_SETTINGS.work,
      break: BREAK_CHOICES.indexOf(brk) >= 0 ? brk : DEFAULT_SETTINGS.break
    };
  }

  function duration(phase, settings) {
    var s = normalizeSettings(settings);
    return (phase === 'break' ? s.break : s.work) * 60 * 1000;
  }

  function remaining(state, now) {
    if (!state.running) return Math.max(0, state.remainingMs);
    return Math.max(0, state.endAt - now);
  }

  function start(state, now, settings) {
    if (state.running) return state;
    var left = Math.max(0, state.remainingMs);
    if (left <= 0) left = duration(state.phase, settings);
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

  function reset(state, settings) {
    state.phase = 'focus';
    state.running = false;
    state.endAt = 0;
    state.remainingMs = duration('focus', settings);
    return state;
  }

  // Settle every phase boundary at or before now. Returns what ended so the
  // UI can chime and count completed focus rounds, even after a long hide.
  function advance(state, now, settings) {
    var result = { changed: false, focusCompleted: 0, ended: null };
    if (!state.running) return result;
    while (state.running && state.endAt <= now) {
      var ended = state.phase;
      if (ended === 'focus') result.focusCompleted++;
      result.ended = ended;
      result.changed = true;
      state.phase = ended === 'focus' ? 'break' : 'focus';
      state.endAt += duration(state.phase, settings);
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
    WORK_CHOICES: WORK_CHOICES,
    BREAK_CHOICES: BREAK_CHOICES,
    DEFAULT_SETTINGS: DEFAULT_SETTINGS,
    create: create,
    normalizeSettings: normalizeSettings,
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
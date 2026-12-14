// Starter logic, with no DOM so node --test can require it.
// Copy this folder, rename the app, and replace these tiny rules with your own.
(function (root) {
  'use strict';

  function create() { return { count: 0 }; }

  // Saved data is untrusted: only a positive whole count survives.
  function normalize(raw) {
    var n = raw ? Math.floor(Number(raw.count)) : 0;
    return { count: isFinite(n) && n > 0 ? n : 0 };
  }

  function increment(state, by) {
    var step = by === undefined ? 1 : Math.floor(Number(by));
    if (!isFinite(step) || step < 1) step = 1;
    state.count += step;
    return state.count;
  }

  function reset(state) { state.count = 0; return state.count; }

  var AppLogic = { create: create, normalize: normalize, increment: increment, reset: reset };
  if (typeof module !== 'undefined' && module.exports) module.exports = AppLogic;
  else root.AppLogic = AppLogic;
})(typeof window !== 'undefined' ? window : globalThis);
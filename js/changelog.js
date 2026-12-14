// What's new: every release, newest first. Starts empty for the community shell.
// RELEASING: add an entry for the new CACHE_VERSION at the top.
(function (root) {
  'use strict';
  var C = [
  { version: 'v0.2.0', date: '2026-12-14', items: ['New: Focus Timer, a repeating 25/5 focus and break timer.'] }
];
  // 'v0.10.0' > 'v0.9.0': compare the numbers, not the text.
  function cmp(a, b) {
    var x = String(a).replace(/^v/, '').split('.').map(Number), y = String(b).replace(/^v/, '').split('.').map(Number);
    for (var i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0);
    return 0;
  }
  var Changelog = { list: C, current: 'v0.2.0', cmp: cmp };
  if (typeof module !== 'undefined' && module.exports) module.exports = Changelog;
  else root.Changelog = Changelog;
})(typeof window !== 'undefined' ? window : globalThis);

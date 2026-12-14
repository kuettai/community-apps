// Theme for every page: Auto (follow the phone), Light or Dark. Saved in ca.theme.v1.
// Loaded in <head> before the stylesheets, without defer, so data-theme is on <html>
// before the first paint and the page never flashes the wrong colours.
// The CSS reads only data-theme="light"|"dark"; Auto picks one from prefers-color-scheme
// and follows it when it changes. Pages that draw on a canvas listen for "themechange".
(function () {
  'use strict';
  var KEY = 'ca.theme.v1';
  var COLORS = { light: '#ebebe8', dark: '#121212' };
  var root = document.documentElement;
  var mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

  function choice() {
    var v = null;
    try { v = localStorage.getItem(KEY); } catch (e) { /* blocked */ }
    return v === 'light' || v === 'dark' ? v : 'auto';
  }
  // A page can pin one theme with <html data-theme-only="light">.
  var only = root.getAttribute('data-theme-only');
  function resolved(c) { if (only === 'light' || only === 'dark') return only; return c === 'auto' ? (mq && mq.matches ? 'dark' : 'light') : c; }

  function apply() {
    var c = choice(), r = resolved(c), was = root.getAttribute('data-theme');
    root.setAttribute('data-theme', r);
    root.setAttribute('data-theme-choice', c);
    // Browser bar colour: both metas get the page colour (they keep their media attributes).
    Array.prototype.forEach.call(document.querySelectorAll('meta[name="theme-color"]'), function (m) { m.setAttribute('content', COLORS[r]); });
    bind();
    if (was && was !== r) window.dispatchEvent(new CustomEvent('themechange', { detail: { theme: r } }));
  }
  function set(c) {
    try { if (c === 'auto') localStorage.removeItem(KEY); else localStorage.setItem(KEY, c); } catch (e) { /* not saved */ }
    apply();
  }

  // The switch: <div data-theme-switch> with three buttons [data-theme-set="auto|light|dark"].
  function bind() {
    var c = choice();
    Array.prototype.forEach.call(document.querySelectorAll('[data-theme-set]'), function (b) {
      b.setAttribute('aria-pressed', String(b.getAttribute('data-theme-set') === c));
      if (!b._th) { b._th = 1; b.addEventListener('click', function () { set(b.getAttribute('data-theme-set')); }); }
    });
  }

  if (mq) {
    var follow = function () { if (choice() === 'auto') apply(); };
    if (mq.addEventListener) mq.addEventListener('change', follow); else if (mq.addListener) mq.addListener(follow);
  }
  window.addEventListener('storage', function (e) { if (e.key === KEY || e.key === null) apply(); });
  // Back/forward cache: another page may have changed it.
  window.addEventListener('pageshow', apply);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', apply);
  apply();

  window.Theme = { KEY: KEY, choice: choice, get: function () { return resolved(choice()); }, set: set };
})();

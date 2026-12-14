// Starter UI: one saved counter. Replace the drawing and the logic together.
// Change KEY when you copy the template (ca.<app id>.v1), so apps never share saves.
(function () {
  'use strict';
  var KEY = 'ca.template.v1';
  var L = window.AppLogic;
  var countEl = document.getElementById('count');
  var statusEl = document.getElementById('status');
  var addBtn = document.getElementById('add');
  var resetBtn = document.getElementById('reset');
  var state = load();

  function load() {
    try { return L.normalize(JSON.parse(localStorage.getItem(KEY))); } catch (e) { return L.create(); }
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* storage blocked: keep playing */ }
  }
  function draw() {
    countEl.textContent = String(state.count);
    statusEl.textContent = state.count === 0 ? 'No taps yet.' : 'Saved on this device.';
  }

  addBtn.addEventListener('click', function () {
    L.increment(state);
    save();
    draw();
  });
  resetBtn.addEventListener('click', function () {
    L.reset(state);
    save();
    draw();
    addBtn.focus();
  });
  // The shared Exit control fires this before it opens the menu.
  document.addEventListener('ca:exit', save);
  window.addEventListener('pagehide', save);

  draw();
})();
// Focus Timer UI. The countdown is derived from Date.now() on every draw,
// so background throttling cannot make it drift.
(function () {
  'use strict';
  var KEY = 'ca.focus-timer.v1';
  var L = window.AppLogic;
  var timeEl = document.getElementById('time');
  var phaseEl = document.getElementById('phase');
  var statusEl = document.getElementById('status');
  var roundsEl = document.getElementById('rounds');
  var startBtn = document.getElementById('start');
  var pauseBtn = document.getElementById('pause');
  var resetBtn = document.getElementById('reset');
  var workSelect = document.getElementById('work-time');
  var breakSelect = document.getElementById('break-time');
  var ledeEl = document.getElementById('lede');
  var stored = loadStored(Date.now());
  var state = L.create(stored.settings);
  var daily = stored.daily;
  var settings = stored.settings;
  var audio = null;
  var lastTitle = '';

  function fmt(ms) {
    var total = Math.ceil(Math.max(0, ms) / 1000);
    var m = Math.floor(total / 60), s = total % 60;
    return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
  }

  function today(now) { return L.dayKey(now); }

  function loadStored(now) {
    var raw = null;
    try { raw = JSON.parse(localStorage.getItem(KEY)); } catch (e) { /* bad JSON: use defaults */ }
    return {
      daily: L.normalizeDaily(raw, today(now)),
      settings: L.normalizeSettings(raw && raw.settings)
    };
  }

  function saveDaily() {
    try {
      localStorage.setItem(KEY, JSON.stringify({ day: daily.day, count: daily.count, settings: settings }));
    } catch (e) { /* storage blocked: keep counting */ }
  }

  function showSettings() {
    workSelect.value = String(settings.work);
    breakSelect.value = String(settings.break);
    ledeEl.textContent = settings.work + ' minutes of focus, then a ' + settings.break + ' minute break.';
  }

  function drawRounds() {
    roundsEl.textContent = 'Focus rounds today: ' + daily.count;
  }

  function refreshDaily(now) {
    var day = today(now);
    if (daily.day === day) return;
    daily = L.normalizeDaily(daily, day);
    saveDaily();
    drawRounds();
  }

  function announce(message) { statusEl.textContent = message; }

  function draw(now) {
    var text = fmt(L.remaining(state, now));
    if (timeEl.textContent !== text) timeEl.textContent = text;
    var label = state.phase === 'focus' ? 'Focus' : 'Break';
    phaseEl.textContent = label;
    timeEl.setAttribute('aria-label', 'Time left in ' + label.toLowerCase() + ': ' + text);
    startBtn.disabled = state.running;
    pauseBtn.disabled = !state.running;
    var title = text + ' ' + label + ' · Focus Timer';
    if (title !== lastTitle) { document.title = title; lastTitle = title; }
  }

  // A soft two-note chime made with Web Audio. No sound file or network.
  function ensureAudio() {
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      if (!audio) audio = new AC();
      if (audio.state === 'suspended') audio.resume();
      return audio;
    } catch (e) { return null; }
  }

  function chime() {
    var ctx = ensureAudio();
    if (!ctx) return;
    var at = ctx.currentTime;
    [523.25, 659.25].forEach(function (freq, i) {
      var start = at + i * 0.22;
      var osc = ctx.createOscillator();
      var gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.08, start + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.7);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.75);
    });
  }

  function settle(now) {
    var result = L.advance(state, now, settings);
    if (!result.changed) return;
    chime();
    daily = L.normalizeDaily(daily, today(now));
    if (result.focusCompleted) {
      L.addRounds(daily, result.focusCompleted);
      saveDaily();
      drawRounds();
    }
    announce(state.phase === 'break' ? 'Focus complete. Break time.' : 'Break complete. Focus time.');
  }

  function tick() {
    var now = Date.now();
    refreshDaily(now);
    settle(now);
    draw(now);
  }

  startBtn.addEventListener('click', function () {
    ensureAudio();
    var now = Date.now();
    L.start(state, now, settings);
    announce(state.phase === 'focus' ? 'Focus started.' : 'Break started.');
    draw(now);
  });

  pauseBtn.addEventListener('click', function () {
    var now = Date.now();
    settle(now);
    L.pause(state, now);
    announce('Paused.');
    draw(now);
  });

  resetBtn.addEventListener('click', function () {
    L.reset(state, settings);
    announce('Timer reset to ' + settings.work + ' minutes of focus.');
    draw(Date.now());
    startBtn.focus();
  });

  function changeTimes() {
    var next = L.normalizeSettings({ work: Number(workSelect.value), break: Number(breakSelect.value) });
    var changed = next.work !== settings.work || next.break !== settings.break;
    settings = next;
    showSettings();
    if (!changed) return;
    L.reset(state, settings);
    saveDaily();
    announce('Work ' + settings.work + ' minutes, break ' + settings.break + ' minutes. Timer reset.');
    draw(Date.now());
  }

  workSelect.addEventListener('change', changeTimes);
  breakSelect.addEventListener('change', changeTimes);

  document.addEventListener('ca:exit', saveDaily);
  window.addEventListener('pagehide', saveDaily);
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') tick();
  });

  drawRounds();
  showSettings();
  tick();
  setInterval(tick, 250);
})();
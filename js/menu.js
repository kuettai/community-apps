// The home menu, from one list. A new app adds ONE entry to GAMES below
// (and its Stats.register in js/stats.js); tests/logic.test.js fails if an
// entry has no group, or a Stats entry has no menu entry.
// The home shows only the player's own list, My apps (ca.myapps.v1).
// A new entry shows up in Categories by itself, with a "New" mark, and is NOT
// put in My apps: the player adds it. Do not add it to DEFAULT_MINE.
//   id:    folder under apps/
//   group: one of GROUPS (Categories shows the groups in that order)
//   daily: true if the app has a daily puzzle (a chip in Today, opened with ?daily)
//   stats: its Stats ids (default [id]); Today ticks when any of them solved today's daily
//   open(get): what "Continue" says about the saved game, or null when nothing is in progress.
//          get(key) returns that localStorage key, parsed.
// The menu page (index.html) draws it; js/app.js marks which app was open last.
(function (root) {
  'use strict';
  var RECENT_KEY = 'ca.recent.v1';
  // My apps: { ids: [app ids, in the player's order], seen: [app ids the player has seen in Categories] }.
  // A game not in seen (and never opened) gets a "New" mark in Categories.
  var MINE_KEY = 'ca.myapps.v1';
  var DEFAULT_MINE = [];
  // Continue rows hidden with their x: { <game id>: <stamp of the save when hidden> }.
  // The row comes back by itself once that game's save changes (you play it again).
  var HIDE_KEY = 'ca.continue.hidden.v1';

  var GROUPS = [
    { id: 'tools', name: 'Everyday tools' },
    { id: 'learn', name: 'Learning' },
    { id: 'health', name: 'Health and wellbeing' },
    { id: 'money', name: 'Money' },
    { id: 'fun', name: 'Fun' },
    { id: 'other', name: 'Other' }
  ];

  // Pip Farm's short numbers (same as PipFarm.fmt): 999, 1.2K, 34.5K, 678K, 1.2M.
  function PipFmt(n) {
    n = Math.floor(+n || 0);
    var u = 0;
    while (n >= 1000 * Math.pow(1000, u) && u < 6) u++;
    if (!u) return String(Math.max(0, n));
    var v = n / Math.pow(1000, u);
    return (v < 100 ? Math.floor(v * 10 + 1e-9) / 10 : Math.floor(v + 1e-9)) + ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi'][u];
  }
  function mmss(ms) {
    var t = Math.floor((+ms || 0) / 1000), m = Math.floor(t / 60), s = t % 60;
    return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
  }
  // Sudoku-style save: { code, solved, elapsed, history }.
  function timed(key, more) {
    return function (get) {
      var s = get(key);
      if (!s || s.solved || !s.code || !((s.history && s.history.length) || s.elapsed >= 1000 || (more && more(s)))) return null;
      return { code: s.code, time: mmss(s.elapsed) };
    };
  }
  function hints(s) { return s.hints > 0; }

  // Apps are added here, one entry per approved request. ICONS is optional:
  // an app without its own icon gets this plain tile.
  var ICONS = {
  'focus-timer': '<svg viewBox="0 0 64 64" aria-hidden="true"><circle class="icon-paper icon-ink" cx="32" cy="35" r="23" stroke-width="3"/><path class="icon-ink" d="M32 17c0-6 3-10 9-11-1 6-4 10-9 11Zm-2 0c-1-6-5-9-11-9 1 5 5 9 11 9Z" fill="none" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><path class="icon-ink" d="M32 25v11l7 5" fill="none" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>'
};
  var DEFAULT_ICON = '<svg viewBox="0 0 64 64" aria-hidden="true"><rect class="icon-paper icon-ink" x="5" y="5" width="54" height="54" rx="8" stroke-width="3"/><path class="icon-ink" d="M20 42V22h24v20M20 30h24" fill="none" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><circle cx="32" cy="22" r="4" style="fill: var(--pencil)"/></svg>';

  // id: folder under apps/. group: one of GROUPS. name, sub: card text.
  // Never add "_template": it is the builder's starter folder, not a user app.
  var GAMES = [
  { id: 'focus-timer', group: 'tools', name: 'Focus Timer', sub: '25 minutes of focus, then a 5 minute break.' }
];
  GAMES.forEach(function (g) {
    g.url = 'apps/' + g.id + '/';
    if (!g.stats) g.stats = [g.id];
    g.icon = ICONS[g.id] || DEFAULT_ICON;
  });

  // ---- reading saved data (every read survives bad or blocked storage) ----
  function store() { try { return root.localStorage || null; } catch (e) { return null; } }
  function get(key) {
    var s = store();
    try { return s ? JSON.parse(s.getItem(key)) : null; } catch (e) { return null; }
  }
  function put(key, v) {
    var s = store();
    try { if (s) s.setItem(key, JSON.stringify(v)); } catch (e) { /* not saved */ }
  }

  // A short id of the raw saved text an app's open() read: it changes whenever the save does.
  function stampOf(text) {
    var h = 5381;
    for (var i = 0; i < text.length; i++) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0;
    return h.toString(36) + '.' + text.length;
  }
  function hiddenRows() {
    var h = get(HIDE_KEY);
    return h && typeof h === 'object' && !Array.isArray(h) ? h : {};
  }
  // Hide one game's Continue row for the save it has now (stamp), or show it again (stamp null).
  function setHidden(id, stamp) {
    var h = hiddenRows();
    if (stamp) h[id] = stamp; else delete h[id];
    put(HIDE_KEY, h);
  }

  // Apps in progress, the one opened last first. Apps never marked come after, in menu order.
  // Rows hidden with their x are left out while their save is unchanged; all=true keeps them.
  function inProgress(all) {
    var recent = get(RECENT_KEY) || {}, hid = hiddenRows(), out = [], s = store();
    GAMES.forEach(function (g, i) {
      var o = null, raw = [];
      function read(key) {
        var v = null;
        try { v = s ? s.getItem(key) : null; } catch (e) { v = null; }
        // Opening an app marks it paused; that is not playing, so it does not count as a change.
        raw.push(key + '=' + String(v).replace(/"paused":(true|false),?/g, ''));
        try { return JSON.parse(v); } catch (e) { return null; }
      }
      try { o = g.open(read); } catch (e) { o = null; }
      if (!o) return;
      var stamp = stampOf(raw.join('\n'));
      if (!all && hid[g.id] === stamp) return;
      out.push({ game: g, info: o, t: +recent[g.id] || 0, i: i, stamp: stamp });
    });
    out.sort(function (a, b) { return b.t - a.t || a.i - b.i; });
    return out;
  }

  function dailyDone(g) {
    var S = root.Stats;
    if (!S || !S.dailyDone) return false;
    return g.stats.some(function (id) { return S.dailyDone(id); });
  }
  function streak(g) {
    var S = root.Stats, n = 0;
    if (!S) return 0;
    g.stats.forEach(function (id) { try { n = Math.max(n, S.summary(id).streak || 0); } catch (e) { /* none */ } });
    return n;
  }

  // ---- My apps ----
  function ids() { return GAMES.map(function (g) { return g.id; }); }
  function byId(id) { for (var i = 0; i < GAMES.length; i++) if (GAMES[i].id === id) return GAMES[i]; return null; }
  function clean(list) {
    var out = [];
    (Array.isArray(list) ? list : []).forEach(function (id) { if (byId(id) && out.indexOf(id) < 0) out.push(id); });
    return out;
  }
  // First load (no ca.myapps.v1): every app this player
  // has opened (ca.recent.v1), saved (a ca.<id>.* key) or has stats for. Opened last comes first.
  function firstList() {
    var s = store(), keys = [], recent = get(RECENT_KEY), S = root.Stats;
    if (!recent || typeof recent !== 'object') recent = {};
    try { for (var i = 0; s && i < s.length; i++) keys.push(s.key(i)); } catch (e) { /* none */ }
    var used = GAMES.filter(function (g) {
      if (+recent[g.id] > 0) return true;
      if (keys.some(function (k) { return k && k.indexOf('ca.' + g.id + '.') === 0; })) return true;
      return !!S && g.stats.some(function (id) { try { return S.summary(id).played > 0; } catch (e) { return false; } });
    }).map(function (g, i) { return { id: g.id, t: +recent[g.id] || 0, i: i }; });
    used.sort(function (a, b) { return b.t - a.t || a.i - b.i; });
    return clean(used.map(function (x) { return x.id; }).concat(DEFAULT_MINE));
  }
  function mineData() {
    var d = get(MINE_KEY);
    if (d && typeof d === 'object' && Array.isArray(d.ids)) return { ids: clean(d.ids), seen: Array.isArray(d.seen) ? d.seen.slice() : [] };
    d = { ids: firstList(), seen: ids() };
    put(MINE_KEY, d);
    return d;
  }
  function mine() { return mineData().ids; }
  function saveMine(list) { var d = mineData(); d.ids = clean(list); put(MINE_KEY, d); return d.ids; }
  function markSeen(id) {
    var d = mineData();
    if (d.seen.indexOf(id) < 0) { d.seen.push(id); put(MINE_KEY, d); }
  }
  function addGame(id) { markSeen(id); var l = mine(); if (l.indexOf(id) < 0) l.push(id); return saveMine(l); }
  function removeGame(id) { return saveMine(mine().filter(function (x) { return x !== id; })); }
  // Move one place up (dir -1) or down (+1).
  function moveGame(id, dir) {
    var l = mine(), i = l.indexOf(id), j = i + dir;
    if (i < 0 || j < 0 || j >= l.length) return l;
    l[i] = l[j]; l[j] = id;
    return saveMine(l);
  }
  function isNew(id) {
    var r = get(RECENT_KEY);
    return mineData().seen.indexOf(id) < 0 && !(r && +r[id] > 0);
  }

  // ---- drawing (index.html only) ----
  var ARROW = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';
  var CHEVRON = '<svg class="ic chev" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>';
  var CROSS = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 6l12 12M18 6 6 18"/></svg>';
  var TICK = '<svg class="ic tick" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12.5l5 5L20 6.5"/></svg>';

  function el(doc, tag, cls, text) {
    var e = doc.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  var UP = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 15l6-6 6 6"/></svg>';
  var DOWN = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>';
  var PLUS = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>';

  function btn(doc, cls, label, html) {
    var b = el(doc, 'button', cls);
    b.type = 'button';
    if (label) b.setAttribute('aria-label', label);
    if (html) b.insertAdjacentHTML('beforeend', html);
    return b;
  }
  // Name, Chinese name, subtitle (the same for My apps and Categories).
  function cardText(doc, g, isNewGame) {
    var t = el(doc, 'div', 'c-text'), h = el(doc, 'h3', null, g.name);
    if (isNewGame) { h.appendChild(doc.createTextNode(' ')); h.appendChild(el(doc, 'span', 'new-tag', 'New')); }
    t.appendChild(h);
    if (g.zh) { var z = el(doc, 'p', 'sub', g.zh); z.lang = 'zh-Hant'; t.appendChild(z); }
    t.appendChild(el(doc, 'p', 'c-sub', g.sub));
    return t;
  }

  // My apps: two cards a row. Edit turns them into rows with up, down and Remove.
  var editing = false;
  function drawMine(doc, focus) {
    var host = doc.getElementById('mine-list'), edit = doc.getElementById('mine-edit');
    if (!host) return;
    var list = mine();
    host.textContent = '';
    if (!list.length) editing = false;
    host.className = editing ? 'm-edit' : 'cards';
    if (edit) {
      edit.hidden = !list.length;
      edit.textContent = editing ? 'Done' : 'Edit';
      edit.setAttribute('aria-pressed', String(editing));
    }
    var empty = doc.getElementById('mine-empty');
    if (empty) empty.hidden = !!list.length;
    var add = doc.getElementById('add-more');
    if (add) add.hidden = !list.length;
    list.forEach(function (id, i) {
      var g = byId(id), li = el(doc, 'li');
      li.setAttribute('data-game', id);
      if (!editing) {
        var a = el(doc, 'a', 'game-card');
        a.href = g.url;
        a.setAttribute('data-game', id);
        a.insertAdjacentHTML('beforeend', g.icon);
        var t = cardText(doc, g);
        var st = el(doc, 'p', 'c-meta');
        st.hidden = true;
        t.appendChild(st);
        a.appendChild(t);
        li.appendChild(a);
      } else {
        li.className = 'm-row';
        li.insertAdjacentHTML('beforeend', g.icon);
        li.appendChild(el(doc, 'span', 'm-name', g.name));
        var up = btn(doc, 'm-btn m-up', 'Move ' + g.name + ' up', UP), down = btn(doc, 'm-btn m-down', 'Move ' + g.name + ' down', DOWN);
        var rm = btn(doc, 'm-btn m-rm', 'Remove ' + g.name + ' from My apps', CROSS);
        up.disabled = i === 0;
        down.disabled = i === list.length - 1;
        up.addEventListener('click', function () { moveGame(id, -1); drawMine(doc, { id: id, act: 'm-up' }); });
        down.addEventListener('click', function () { moveGame(id, 1); drawMine(doc, { id: id, act: 'm-down' }); });
        rm.addEventListener('click', function () {
          removeGame(id);
          var next = list[i + 1] || list[i - 1];
          drawMine(doc, next ? { id: next, act: 'm-rm' } : { done: true });
        });
        li.appendChild(up);
        li.appendChild(down);
        li.appendChild(rm);
      }
      host.appendChild(li);
    });
    if (focus) {
      var to = null;
      if (focus.id) {
        to = host.querySelector('li[data-game="' + focus.id + '"] .' + focus.act);
        if (to && to.disabled) to = host.querySelector('li[data-game="' + focus.id + '"] .m-btn:not([disabled])');
      }
      to = to || (edit && !edit.hidden ? edit : doc.getElementById('add-more'));
      if (to) to.focus();
    }
    drawToday(doc);
    drawStreaks(doc);
  }

  // Categories: every app, grouped. The card opens the app; Add / Remove changes My apps.
  function drawCats(doc, focusId) {
    var host = doc.getElementById('groups');
    if (!host) return;
    host.textContent = '';
    var list = mine(), fresh = 0;
    GROUPS.forEach(function (gr) {
      var apps = GAMES.filter(function (g) { return g.group === gr.id; });
      if (!apps.length) return;
      var sec = el(doc, 'section', 'group');
      sec.setAttribute('data-group', gr.id);
      sec.setAttribute('aria-labelledby', 'gh-' + gr.id);
      var h = el(doc, 'h2', 'g-head');
      h.id = 'gh-' + gr.id;
      h.appendChild(el(doc, 'span', 'g-name', gr.name));
      var n = el(doc, 'span', 'g-n', String(apps.length));
      n.setAttribute('aria-label', apps.length === 1 ? '1 app' : apps.length + ' apps');
      h.appendChild(doc.createTextNode(' '));
      h.appendChild(n);
      var ul = el(doc, 'ul', 'cat-list');
      ul.id = 'g-' + gr.id;
      apps.forEach(function (g) {
        var li = el(doc, 'li', 'cat-row'), a = el(doc, 'a', 'card'), nw = isNew(g.id), have = list.indexOf(g.id) >= 0;
        if (nw) fresh++;
        a.href = g.url;
        a.setAttribute('data-game', g.id);
        a.insertAdjacentHTML('beforeend', g.icon);
        a.appendChild(cardText(doc, g, nw));
        a.addEventListener('click', function () { markSeen(g.id); });
        var b = btn(doc, 'c-add' + (have ? ' on' : ''), (have ? 'Remove ' + g.name + ' from' : 'Add ' + g.name + ' to') + ' My apps', have ? '' : PLUS);
        b.appendChild(el(doc, 'span', null, have ? 'Remove' : 'Add'));
        b.setAttribute('data-game', g.id);
        b.setAttribute('aria-pressed', String(have));
        b.addEventListener('click', function () {
          if (mine().indexOf(g.id) >= 0) removeGame(g.id); else addGame(g.id);
          drawCats(doc, g.id);
        });
        li.appendChild(a);
        li.appendChild(b);
        ul.appendChild(li);
      });
      sec.appendChild(h);
      sec.appendChild(ul);
      host.appendChild(sec);
    });
    var catsEmpty = doc.getElementById('cats-empty');
    if (catsEmpty) catsEmpty.hidden = GAMES.length !== 0;
    var tag = doc.getElementById('cats-new');
    if (tag) { tag.hidden = !fresh; tag.textContent = fresh + ' new'; }
    if (focusId) { var f = host.querySelector('button.c-add[data-game="' + focusId + '"]'); if (f) f.focus(); }
  }

  // Two views on one page: My apps (the address with no #) and Categories (#categories).
  function isCats() { return (root.location && root.location.hash) === '#categories'; }
  function showView(doc) {
    var cats = isCats(), vm = doc.getElementById('view-mine'), vc = doc.getElementById('view-cats');
    if (!vm || !vc) return;
    if (cats) editing = false;
    vm.hidden = cats;
    vc.hidden = !cats;
    [['tab-mine', !cats], ['tab-cats', cats]].forEach(function (t) {
      var a = doc.getElementById(t[0]);
      if (!a) return;
      if (t[1]) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    drawCats(doc);
    drawMine(doc);
    drawContinue(doc);
  }
  function wireViews(doc) {
    function go(cats) {
      return function (e) {
        if (e.defaultPrevented || e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        if (cats !== isCats()) {
          try { root.history.pushState(null, '', cats ? '#categories' : root.location.pathname + root.location.search); } catch (err) { root.location.hash = cats ? 'categories' : ''; }
          showView(doc);
          root.scrollTo(0, 0);
        }
      };
    }
    [['tab-mine', false], ['tab-cats', true], ['add-more', true]].forEach(function (t) {
      var a = doc.getElementById(t[0]);
      if (a) a.addEventListener('click', go(t[1]));
    });
    var edit = doc.getElementById('mine-edit');
    if (edit) edit.addEventListener('click', function () { editing = !editing; drawMine(doc, { done: true }); });
    root.addEventListener('popstate', function () { showView(doc); });
    root.addEventListener('hashchange', function () { showView(doc); });
  }

  // Continue: one row per game in progress, the latest first (an ink bar, id "continue"),
  // each with its own x. The x hides that row only; the saved game stays.
  var undo = { timer: 0, id: null };
  function drawContinue(doc, focusAt) {
    var wrap = doc.getElementById('continue-wrap'), host = doc.getElementById('continue-list');
    if (!wrap || !host) return;
    var list = inProgress();
    host.textContent = '';
    wrap.hidden = !list.length;
    list.forEach(function (x, n) {
      var li = el(doc, 'li', 'c-row' + (n ? '' : ' first')), a = el(doc, 'a', 'continue');
      if (!n) a.id = 'continue';
      a.href = x.game.url;
      a.setAttribute('data-game', x.game.id);
      // textContent reads "Continue: <game> <code> <time>"; the spans only style it.
      [['c-lbl', 'Continue:'], ['c-game', x.game.name], ['c-code', x.info.code], ['c-time', x.info.time]].forEach(function (p, i) {
        if (!p[1]) return;
        if (i) a.appendChild(doc.createTextNode(' '));
        a.appendChild(el(doc, 'span', p[0], p[1]));
      });
      a.insertAdjacentHTML('beforeend', ARROW);
      var b = el(doc, 'button', 'c-x');
      b.type = 'button';
      b.setAttribute('aria-label', 'Hide Continue for ' + x.game.name);
      b.setAttribute('data-game', x.game.id);
      b.insertAdjacentHTML('beforeend', CROSS);
      b.addEventListener('click', function () { hideRow(doc, x, n); });
      li.appendChild(a);
      li.appendChild(b);
      host.appendChild(li);
    });
    if (focusAt != null) {
      var xs = host.querySelectorAll('.c-x');
      var to = xs[Math.min(focusAt, xs.length - 1)] || doc.getElementById('continue-undo');
      if (to) to.focus();
    }
  }
  function hideRow(doc, x, n) {
    setHidden(x.game.id, x.stamp);
    undo.id = x.game.id;
    var t = doc.getElementById('continue-toast');
    if (t) {
      t.querySelector('.ct-text').textContent = 'Continue for ' + x.game.name + ' hidden';
      t.hidden = false;
      clearTimeout(undo.timer);
      undo.timer = setTimeout(function () { closeToast(doc); }, 4000);
    }
    drawContinue(doc, n);
  }
  function closeToast(doc) {
    clearTimeout(undo.timer);
    var t = doc.getElementById('continue-toast');
    if (!t || t.hidden) return;
    var had = t.contains(doc.activeElement);
    t.hidden = true;
    undo.id = null;
    if (had) {
      var to = doc.querySelector('#continue-list .c-x, #today-list a, #today-all:not([hidden]), #mine-list a, #add-more');
      if (to) to.focus();
    }
  }
  function wireToast(doc) {
    var btn = doc.getElementById('continue-undo');
    if (!btn) return;
    btn.addEventListener('click', function () {
      var id = undo.id;
      if (id) setHidden(id, null);
      closeToast(doc);
      drawContinue(doc);
      var a = doc.querySelector('#continue-list a[data-game="' + id + '"]');
      if (a) a.focus();
    });
  }

  // Today: a chip for each daily game in My apps (the section hides when there is none).
  function drawToday(doc) {
    var mineIds = mine(), wrap = doc.getElementById('today');
    var dailies = mineIds.map(byId).filter(function (g) { return g.daily; });
    if (wrap) wrap.hidden = !dailies.length;
    var today = doc.getElementById('today-list');
    if (today) {
      today.textContent = '';
      // Not done first (My apps order), then the done ones, small and ticked.
      dailies = dailies.map(function (g) { return { g: g, ok: dailyDone(g) }; });
      var todo = dailies.filter(function (x) { return !x.ok; }), done = dailies.length - todo.length;
      todo.concat(dailies.filter(function (x) { return x.ok; })).forEach(function (x) {
        var g = x.g, li = el(doc, 'li'), a = el(doc, 'a', 'chip' + (x.ok ? ' done' : ''));
        a.href = g.url + '?daily';
        a.setAttribute('data-game', g.id);
        if (x.ok) a.insertAdjacentHTML('beforeend', TICK);
        a.appendChild(el(doc, 'span', null, g.name));
        if (x.ok) a.appendChild(el(doc, 'span', 'vh', ', solved today'));
        li.appendChild(a);
        today.appendChild(li);
      });
      var n = dailies.length, all = n > 0 && done === n;
      var cnt = doc.getElementById('today-count');
      if (cnt) { cnt.textContent = done + ' of ' + n; cnt.hidden = all; }
      // All done: one quiet line instead of the strip; it opens the done chips.
      var line = doc.getElementById('today-all');
      if (line) {
        line.hidden = !all;
        line.setAttribute('aria-expanded', 'false');
        line.querySelector('.ta-text').textContent = n === 1 ? 'Done today' : 'All ' + n + ' done today';
        if (!line._wired) {
          line._wired = true;
          line.addEventListener('click', function () {
            var open = line.getAttribute('aria-expanded') !== 'true';
            line.setAttribute('aria-expanded', String(open));
            today.hidden = !open;
          });
        }
      }
      today.hidden = all;
    }
  }
  function drawStreaks(doc) {
    GAMES.forEach(function (g) {
      var m = doc.querySelector('a.game-card[data-game="' + g.id + '"] .c-meta');
      if (!m) return;
      var s = streak(g);
      m.hidden = !s;
      m.textContent = s ? s + '-day streak' : '';
    });
  }

  var Menu = { GROUPS: GROUPS, GAMES: GAMES, RECENT_KEY: RECENT_KEY, MINE_KEY: MINE_KEY, DEFAULT_MINE: DEFAULT_MINE,
    mine: mine, addGame: addGame, removeGame: removeGame, moveGame: moveGame, isNew: isNew, markSeen: markSeen, HIDE_KEY: HIDE_KEY, inProgress: inProgress, setHidden: setHidden };

  if (typeof module !== 'undefined' && module.exports) module.exports = Menu;
  else {
    root.Menu = Menu;
    var doc = root.document;
    if (doc && doc.getElementById('groups')) {
      wireToast(doc);
      wireViews(doc);
      showView(doc);
      // Back from an app restores this page from the browser cache: draw it again.
      root.addEventListener('pageshow', function (e) { if (e.persisted) showView(doc); });
    }
  }
})(typeof window !== 'undefined' ? window : globalThis);

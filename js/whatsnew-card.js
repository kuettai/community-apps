// Menu "What's new" card (v1.13.0). After an update (last seen version older than
// the current one) the menu shows a small card once: the newest items, See all
// (whatsnew/) and Close. Close or See all remembers the version (ca.whatsnew.seen).
// A first visit (no saved apps, nothing seen) just records the version: no card.
(function () {
  'use strict';
  var C = window.Changelog, KEY = 'ca.whatsnew.seen';
  if (!C) return;
  var seen = null;
  try { seen = localStorage.getItem(KEY); } catch (e) { return; }
  function remember() { try { localStorage.setItem(KEY, C.current); } catch (e) { /* blocked */ } }
  if (!seen) {
    // Someone who played before v1.13.0 has ca.* keys but no seen version: show it.
    // ca.myapps.v1 does not count: the menu writes it on a first visit.
    var played = false;
    try { for (var i = 0; i < localStorage.length; i++) if (/^ca\.(?!myapps\.)/.test(localStorage.key(i))) { played = true; break; } } catch (e) { /* ignore */ }
    if (!played) { remember(); return; }
  } else if (C.cmp(seen, C.current) >= 0) return;
  if (!C.list.length) return;
  var v = C.list[0], intro = document.querySelector('main .intro');
  if (!intro) return;
  var card = document.createElement('section');
  card.className = 'wn-card';
  card.id = 'wn-card';
  card.setAttribute('aria-labelledby', 'wn-card-h');
  card.innerHTML = '<h2 id="wn-card-h"></h2><ul></ul><div class="wn-row"><a class="btn" href="whatsnew/">See all</a>' +
    '<button type="button" class="btn wn-close" aria-label="Close What\u2019s new"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg> Close</button></div>';
  card.querySelector('h2').textContent = 'What\u2019s new in ' + v.version;
  var ul = card.querySelector('ul');
  v.items.slice(0, 3).forEach(function (it) { var li = document.createElement('li'); li.textContent = it; ul.appendChild(li); });
  intro.parentNode.insertBefore(card, intro.nextSibling);
  card.querySelector('a').addEventListener('click', remember);
  card.querySelector('.wn-close').addEventListener('click', function () {
    remember();
    card.remove();
    var h = document.querySelector('main h2, main a, main button');
    if (h && h.focus) h.focus({ preventScroll: true });
  });
})();

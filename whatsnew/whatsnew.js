// What's new page: draws js/changelog.js, newest first. Opening it counts
// as having seen the current version (the menu card then stays away).
(function () {
  'use strict';
  var C = window.Changelog, main = document.getElementById('wn');
  if (!C || !main) return;
  var empty = document.getElementById('wn-empty');
  if (empty) empty.hidden = C.list.length !== 0;
  C.list.forEach(function (v, i) {
    var sec = document.createElement('section');
    sec.setAttribute('aria-labelledby', 'v-' + i);
    var h = document.createElement('h2');
    h.id = 'v-' + i;
    h.appendChild(document.createTextNode(v.version + ' '));
    var t = document.createElement('time');
    t.dateTime = v.date;
    t.textContent = new Date(v.date + 'T12:00:00').toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
    h.appendChild(t);
    if (i === 0) { var tag = document.createElement('span'); tag.className = 'tag'; tag.textContent = 'Latest'; h.appendChild(tag); }
    sec.appendChild(h);
    var ul = document.createElement('ul');
    v.items.forEach(function (it) { var li = document.createElement('li'); li.textContent = it; ul.appendChild(li); });
    sec.appendChild(ul);
    main.appendChild(sec);
  });
  try { localStorage.setItem('ca.whatsnew.seen', C.current); } catch (e) { /* blocked */ }
})();

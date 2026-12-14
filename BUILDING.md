# Building a mini-app

Every app starts as a copy of `apps/_template/`. That folder is a builder tool:
it is not in the menu, it is not in the service-worker cache, and users never
see it. Work on a feature branch and open a pull request. Never commit or push
`main`.

## 1. Copy the starter

```sh
cp -R apps/_template apps/<id>
```

Use a short lower-case `<id>` with no spaces. It becomes the folder and the menu
id. Then:

- Rename the title, heading, text, and art in `apps/<id>/index.html`.
- Replace the tiny counter in `apps/<id>/logic.js` and `apps/<id>/app.js` with
  the app's rules and UI. Keep the logic free of the DOM so `node --test` can
  load it.
- Change the saved-data key in `apps/<id>/app.js` from `ca.template.v1` to
  `ca.<id>.v1`. If the app uses `data.js`, change its consent, cache, backoff,
  and attempt keys from `ca.template.*` to `ca.<id>.*` too.
- Keep `aria` labels on controls, tap targets at least 44 px, and layout that
  fits 320 px and 390 px. Keep the shared `js/theme.js` and `css/common.css`
  so light and dark work, and keep the reduced-motion CSS.
- The app must work with the network off. Do not add CDN scripts, web fonts,
  trackers, ads, or API keys. Copy any library into the repo and check it.

The starter includes `data.js` for apps that fetch outside data. An app that
does not fetch can leave it unused, or delete it and its script tag.

## 2. Register the app

In `js/menu.js`, add one entry to `GAMES`:

```js
{ id: '<id>', group: 'tools', name: 'My app', sub: 'One short line.' }
```

`group` is the category and must be one of `GROUPS`: `tools`, `learn`, `health`,
`money`, `fun`, or `other`. The entry puts the app in Categories. Do not add it
to `DEFAULT_MINE`: each user chooses My apps. Do not add `_template` to
`GAMES`.

In `sw.js`, add the app folder and each of its files to `PRECACHE`:

```js
'./apps/<id>/',
'./apps/<id>/index.html',
'./apps/<id>/template.css',
'./apps/<id>/logic.js',
'./apps/<id>/data.js',
'./apps/<id>/app.js',
```

Keep `_template` out of `PRECACHE`. The offline app must be in the cache before
its first visit.

## 3. Version and What's new

The template itself does not change the site version. A real release does:

- New app or feature: add 0.1 to the minor number (`v0.1.0` -> `v0.2.0`).
- Fix only: add 0.0.1 (`v0.2.0` -> `v0.2.1`).

Change `CACHE_VERSION` in `sw.js`. In `js/changelog.js`, set `current` to the
same value and add a new entry at the top of `C`:

```js
var C = [
  { version: 'v0.2.0', date: '2026-12-14', items: ['New: My app.'] },
  // older entries stay below, newest first
];
var Changelog = { list: C, current: 'v0.2.0', cmp: cmp };
```

Use the release date. Keep older entries.

## 4. Test, one suite at a time

Run from the repo root. Do not run two browser suites together.

```sh
node --test --test-concurrency=4 --test-reporter=./tests/short-reporter.mjs tests/*.test.js
```

Then each browser suite on its own, using the Playwright folder and Chromium
this machine provides:

```sh
NODE_PATH=<dir with node_modules/playwright> E2E_CHROME=<chromium> node tests/e2e-menu.js
NODE_PATH=<dir with node_modules/playwright> E2E_CHROME=<chromium> node tests/e2e-theme.js
NODE_PATH=<dir with node_modules/playwright> E2E_CHROME=<chromium> node tests/e2e-whatsnew.js
NODE_PATH=<dir with node_modules/playwright> E2E_CHROME=<chromium> node apps/_template/smoke.e2e.js
```

Copy `apps/_template/smoke.e2e.js` to `tests/e2e-<id>.js`, point `APP` at
`apps/<id>/`, and run that suite on its own too. All checks must pass.

For the new app, check both 390 px and 320 px in light and dark: no sideways
scroll, no clipped controls, every tap target at least 44 px, visible focus,
and the count or result announced. Check reduced motion. Check that the app
opens and works with the network off after one online visit. Check that no
request leaves the site.

## 5. Data from outside sites

Prefer baking the data into the app at build time. A live fetch is only for
data that must be fresh, and only with the owner's approval for that app.

- Use well-known, reputable, free, keyless HTTPS sites. No keys, logins,
  personal credentials, accounts, or personal data in a request.
- GET and OPTIONS only. Never POST, PUT, PATCH, or DELETE. The optional
  `AppData.get` wrapper refuses every method except GET.
- In `apps/<id>/index.html`, replace `connect-src 'none'` with exactly the
  approved site, for example `connect-src https://api.example.org`. Keep the
  rest of the Content-Security-Policy unchanged. One app, one approved site.
- Call `AppData.get(url, { site: 'api.example.org' })` only when the app needs
  fresh data. The first call shows the one-time prompt: "This app pulls free,
  keyless data from <site>. Do you want to proceed?" A no is saved, no request
  is made, and the app keeps its stored copy. Do not ask again.
- The helper caches the last copy and its `updated` time. Show that time as
  "Last updated" when the app displays the data. On HTTP 429 it waits, using
  `Retry-After` when given, and stays on the cached copy.
- Credit the data source in the app. Follow the site's terms and be kind to
  it: fetch only when needed and keep the cache.

## 6. Branch, commit, pull request

```sh
git checkout -b app/<id>
git config user.email "7845445+kuettai@users.noreply.github.com"
git add apps/<id> tests/e2e-<id>.js js/menu.js sw.js js/changelog.js
git commit -m "Add <app name>"
git push origin app/<id>
gh pr create --base main --head app/<id>
```

Stage only the files you mean to ship. Do not push `main`, do not merge your
own pull request, and do not skip review. The owner merges.

See [SECURITY.md](SECURITY.md) for the safety rules and
[tests/TESTING.md](tests/TESTING.md) for the test harness.
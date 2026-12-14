# Testing Community Apps

Run from the repo root. The commands print failures and totals only.

## Logic tests

```sh
node --test --test-concurrency=4 --test-reporter=./tests/short-reporter.mjs tests/*.test.js
```

## Browser tests

Playwright is supplied by the machine running the test. Set `NODE_PATH` to the
folder that contains `node_modules/playwright`, and `E2E_CHROME` to a Chromium
binary. Run one suite at a time.

```sh
NODE_PATH=<dir with node_modules/playwright> E2E_CHROME=<chromium> node tests/e2e-menu.js
NODE_PATH=<dir with node_modules/playwright> E2E_CHROME=<chromium> node tests/e2e-theme.js
NODE_PATH=<dir with node_modules/playwright> E2E_CHROME=<chromium> node tests/e2e-whatsnew.js
```

Each suite serves the repo from a local subfolder, like GitHub Pages
`/community-apps/`, and checks offline use, 390 px and 320 px, light and dark.
Screenshots go to `tests/out-menu`, `tests/out-theme` and `tests/out-whatsnew`.
Set `E2E_PORT` to choose the local port. The server binds to 127.0.0.1 only.

// A short node --test reporter (dev only): each failing test with its file and the first lines of its error, then
// one total line. Run: node --test --test-reporter=./tests/short-reporter.mjs tests/*.test.js
import path from 'node:path';

export default async function* short(source) {
  let pass = 0, fail = 0, skip = 0;
  const t0 = Date.now(), files = new Set();
  for await (const ev of source) {
    const d = ev.data || {};
    if (ev.type === 'test:pass' || ev.type === 'test:fail') files.add(d.file);
    if (ev.type === 'test:pass') {
      if (d.details && d.details.type === 'suite') continue;
      if (d.skip || d.todo) skip++; else pass++;
    } else if (ev.type === 'test:fail') {
      if (d.details && d.details.type === 'suite' && !(d.details.error && d.details.error.failureType === 'hookFailed')) continue;
      fail++;
      const e = d.details && d.details.error, c = e && e.cause ? e.cause : e;
      const msg = String((c && (c.message || c)) || 'failed').split('\n').filter((l) => l.trim()).slice(0, 6).join('\n    ');
      yield 'FAIL ' + (d.file ? path.relative(process.cwd(), d.file) + ': ' : '') + d.name + '\n    ' + msg + '\n';
    }
  }
  yield 'logic: ' + pass + ' pass, ' + fail + ' fail' + (skip ? ', ' + skip + ' skipped' : '') + ', ' + files.size + ' file' + (files.size === 1 ? '' : 's') + ', ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s\n';
}

// OPTIONAL helper for an app that fetches one approved, keyless data site.
// It is off until the app calls it, and the page CSP must name that one site.
// Rules: GET only; ask once before the first fetch; keep the last copy with its
// time; a "no" keeps the app on that copy; HTTP 429 backs off.
(function (root) {
  'use strict';

  var DEFAULTS = {
    consentKey: 'ca.template.consent.v1',
    cacheKey: 'ca.template.data.v1',
    backoffKey: 'ca.template.backoff.v1',
    attemptKey: 'ca.template.attempts.v1'
  };
  var MIN_BACKOFF = 60 * 1000;
  var MAX_BACKOFF = 60 * 60 * 1000;

  function fallbackStorage() {
    var m = {};
    return {
      getItem: function (k) { return Object.prototype.hasOwnProperty.call(m, k) ? m[k] : null; },
      setItem: function (k, v) { m[k] = String(v); },
      removeItem: function (k) { delete m[k]; }
    };
  }
  function safeStorage() {
    try { return root.localStorage || fallbackStorage(); } catch (e) { return fallbackStorage(); }
  }
  function read(storage, key) {
    try { var v = storage.getItem(key); return v ? JSON.parse(v) : null; } catch (e) { return null; }
  }
  function write(storage, key, value) {
    try { storage.setItem(key, JSON.stringify(value)); return true; } catch (e) { return false; }
  }
  function nowOf(options) {
    return typeof options.now === 'function' ? options.now() : (options.now === undefined ? Date.now() : options.now);
  }
  function cached(storage, key) {
    var c = read(storage, key);
    return c && typeof c === 'object' ? c : { data: null, updated: null };
  }
  function withCache(result, cache) {
    result.data = cache.data;
    result.updated = cache.updated;
    return result;
  }

  // The one-time prompt. The answer is saved, so it is never asked twice.
  function askConsent(site, options) {
    options = options || {};
    var storage = options.storage || safeStorage();
    var key = options.consentKey || DEFAULTS.consentKey;
    var saved = read(storage, key);
    if (saved && (saved.answer === 'yes' || saved.answer === 'no')) return saved.answer === 'yes';
    var ask = options.confirm || root.confirm || function () { return false; };
    var ok = !!ask('This app pulls free, keyless data from ' + site + '. Do you want to proceed?');
    write(storage, key, { answer: ok ? 'yes' : 'no', at: new Date(nowOf(options)).toISOString() });
    return ok;
  }

  function retryAfterMs(res, attempt, now) {
    var header = res && res.headers && res.headers.get ? res.headers.get('Retry-After') : null;
    if (header) {
      var secs = Number(header);
      if (isFinite(secs) && secs >= 0) return secs * 1000;
      var at = Date.parse(header);
      if (isFinite(at)) return Math.max(0, at - now);
    }
    return Math.min(MAX_BACKOFF, MIN_BACKOFF * Math.pow(2, Math.max(0, attempt - 1)));
  }

  // GET only. Passing any other method throws before a request or a prompt.
  function get(url, options) {
    options = options || {};
    var method = String(options.method || 'GET').toUpperCase();
    if (method !== 'GET') throw new Error('Only GET is allowed, not ' + method);
    var storage = options.storage || safeStorage();
    var site = options.site || new URL(url).host;
    var cache = cached(storage, options.cacheKey || DEFAULTS.cacheKey);
    if (!askConsent(site, {
      storage: storage,
      consentKey: options.consentKey,
      confirm: options.confirm,
      now: nowOf(options)
    })) return Promise.resolve(withCache({ ok: false, consent: false }, cache));

    var now = nowOf(options);
    var next = read(storage, options.backoffKey || DEFAULTS.backoffKey) || 0;
    if (now < next) return Promise.resolve(withCache({ ok: false, status: 429, backoff: true, retryAfterMs: next - now }, cache));

    var fetchFn = options.fetch || root.fetch;
    if (!fetchFn) return Promise.reject(new Error('fetch is not available'));
    return Promise.resolve(fetchFn(url, { method: 'GET' })).then(function (res) {
      if (res.status === 429) {
        var attempt = (read(storage, options.attemptKey || DEFAULTS.attemptKey) || 0) + 1;
        var wait = retryAfterMs(res, attempt, now);
        write(storage, options.attemptKey || DEFAULTS.attemptKey, attempt);
        write(storage, options.backoffKey || DEFAULTS.backoffKey, now + wait);
        return withCache({ ok: false, status: 429, retryAfterMs: wait }, cache);
      }
      if (!res.ok) return withCache({ ok: false, status: res.status }, cache);
      return res.json().then(function (data) {
        var updated = new Date(now).toISOString();
        write(storage, options.cacheKey || DEFAULTS.cacheKey, { data: data, updated: updated });
        write(storage, options.attemptKey || DEFAULTS.attemptKey, 0);
        return { ok: true, status: res.status, data: data, updated: updated };
      });
    }).catch(function (err) {
      return withCache({ ok: false, error: String(err && err.message || err) }, cache);
    });
  }

  var AppData = { DEFAULTS: DEFAULTS, askConsent: askConsent, get: get, retryAfterMs: retryAfterMs };
  if (typeof module !== 'undefined' && module.exports) module.exports = AppData;
  else root.AppData = AppData;
})(typeof window !== 'undefined' ? window : globalThis);
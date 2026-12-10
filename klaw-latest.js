/* K-Law 방법론의 최신 버전을 찾는다(2026-12-10). 법원 워커가 읽는 저장소의 ops/klaw-court/ 폴더에서 klaw_v<주>_<부>.md 중 가장 높은 번호를 고른다.
   목록을 읽지 못하면(오프라인·호출 한도) 마지막으로 알려진 버전으로 돌아간다. 결과는 10분 동안 기억한다. */
(function (root) {
  'use strict';
  var FALLBACK = { ver: '19.1', file: 'klaw_v19_1.md' };
  var KEY = 'klaw-latest-v1', TTL = 600000;
  var API = 'https://api.github.com/repos/Openhash-Gopang/mail/contents/ops/klaw-court';
  var RAW = 'https://raw.githubusercontent.com/Openhash-Gopang/mail/main/ops/klaw-court/';
  function pick(list) {
    var best = null;
    (list || []).forEach(function (f) {
      var name = typeof f === 'string' ? f : (f && f.name), m = /^klaw_v(\d+)_(\d+)\.md$/.exec(name || ''); if (!m) return;
      var a = +m[1], b = +m[2];
      if (!best || a > best.a || (a === best.a && b > best.b)) best = { a: a, b: b, file: m[0] };
    });
    return best ? { ver: best.a + '.' + best.b, file: best.file } : null;
  }
  function get() {
    try { var c = JSON.parse(root.sessionStorage.getItem(KEY) || 'null'); if (c && Date.now() - c.t < TTL) return Promise.resolve(c.v); } catch (e) { /* 저장소를 못 쓰면 건너뜀 */ }
    return root.fetch(API, { headers: { Accept: 'application/vnd.github+json' } })
      .then(function (r) { if (!r.ok) throw new Error('http ' + r.status); return r.json(); })
      .then(function (list) {
        var v = pick(list); if (!v) throw new Error('none');
        try { root.sessionStorage.setItem(KEY, JSON.stringify({ t: Date.now(), v: v })); } catch (e) { /* 무시 */ }
        return v;
      })
      .catch(function () { return FALLBACK; });
  }
  var api = { get: get, pick: pick, rawUrl: function (file) { return RAW + file; }, FALLBACK: FALLBACK };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.KlawLatest = api;
})(typeof window !== 'undefined' ? window : globalThis);

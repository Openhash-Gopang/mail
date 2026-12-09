/* klaw-evidence.js — 재판(K-Law·K-Med) 사건 관련 기록: 재판부가 당사자 PDV 에서 받은 묶음을 다시 검증한다 (2026-12-10)
   PDV 쪽(hondi pdv-evidence.js)이 이미 검증해 내주지만, 재판부는 받은 묶음을 자기 쪽에서 한 번 더 검증한다(믿고 받지 않는다).
   - 묶음: { schema:'pdv-evidence/1', court, case, side, scope, ts, items:[{org, orgName, orgPub, rec, sig, anchor, openhash}] }
   - 항목마다: 기관 공개키 지문 = org, 서명 = ECDSA P-256({org, rec}), 앵커 해시 = sha256(canonical({org, rec, sig})), 앵커 시각 ≥ 기록 시각.
   - OpenHash Network 확인은 anchorCheck 훅(true 확인 · false 거부 · null 확인 못함). 훅이 없으면 앵커가 있어도 '확인 못함'으로 둔다. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.KlawEvidence = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var WINDOW = 24 * 3600000;
  function subtle() { var c = (typeof globalThis !== 'undefined' && globalThis.crypto) || (typeof self !== 'undefined' && self.crypto); return c.subtle; }
  function canonical(v) {
    if (v === null || typeof v !== 'object') return JSON.stringify(v === undefined ? null : v);
    if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']';
    return '{' + Object.keys(v).sort().filter(function (k) { return v[k] !== undefined; }).map(function (k) { return JSON.stringify(k) + ':' + canonical(v[k]); }).join(',') + '}';
  }
  function hex(buf) { return Array.prototype.map.call(new Uint8Array(buf), function (b) { return ('0' + b.toString(16)).slice(-2); }).join(''); }
  function unhex(h) { var a = new Uint8Array(h.length / 2); for (var i = 0; i < a.length; i++) a[i] = parseInt(h.substr(i * 2, 2), 16); return a; }
  function pubOnly(j) { return { kty: 'EC', crv: 'P-256', x: String(j && j.x || ''), y: String(j && j.y || '') }; }
  function sha256hex(s) { return subtle().digest('SHA-256', new TextEncoder().encode(s)).then(hex); }
  function orgId(pub) { return sha256hex(canonical(pubOnly(pub))).then(function (h) { return h.slice(0, 16); }); }
  function verifySig(pub, payload, sigHex) {
    if (!pub || typeof sigHex !== 'string' || !/^[0-9a-f]{128}$/.test(sigHex)) return Promise.resolve(false);
    return subtle().importKey('jwk', pubOnly(pub), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify'])
      .then(function (k) { return subtle().verify({ name: 'ECDSA', hash: 'SHA-256' }, k, unhex(sigHex), new TextEncoder().encode(canonical(payload))); })
      .catch(function () { return false; });
  }

  function checkItem(it, anchorCheck) {
    if (!it || !it.rec || !(Number(it.rec.at) > 0) || !it.orgPub) return Promise.resolve({ ok: false, error: 'BAD_ITEM' });
    return orgId(it.orgPub).then(function (id) {
      if (id !== it.org) return { ok: false, error: 'KEY_MISMATCH' };
      return verifySig(it.orgPub, { org: it.org, rec: it.rec }, it.sig).then(function (ok) {
        if (!ok) return { ok: false, error: 'BAD_SIGNATURE' };
        var a = it.anchor;
        if (!a) return { ok: true, openhash: 'none' };
        return sha256hex(canonical({ org: it.org, rec: it.rec, sig: it.sig })).then(function (h) {
          if (h !== a.contentHash) return { ok: false, error: 'ANCHOR_MISMATCH' };
          if (Number(a.timestamp) < Number(it.rec.at)) return { ok: false, error: 'ANCHOR_BEFORE_RECORD' };
          return Promise.resolve(anchorCheck ? anchorCheck(a) : null).then(function (c) {
            if (c === false) return { ok: false, error: 'ANCHOR_REJECTED' };
            return { ok: true, openhash: c === true ? 'confirmed' : 'unconfirmed' };
          }, function () { return { ok: true, openhash: 'unconfirmed' }; });
        });
      });
    });
  }

  /** 받은 묶음 검증. expect = { case, side, court(기관 id) }. 통과한 항목만 items 에 남기고 나머지는 excluded 에 사유와 함께 둔다. */
  function verifyBundle(b, expect, anchorCheck, now) {
    now = now || Date.now(); expect = expect || {};
    if (!b || b.schema !== 'pdv-evidence/1' || !Array.isArray(b.items)) return Promise.resolve({ error: 'BAD_BUNDLE' });
    if (expect.case && b.case !== expect.case) return Promise.resolve({ error: 'WRONG_CASE' });
    if (expect.side && b.side !== expect.side) return Promise.resolve({ error: 'WRONG_SIDE' });
    if (expect.court && b.court !== expect.court) return Promise.resolve({ error: 'WRONG_COURT' });
    if (Math.abs(now - Number(b.ts)) > WINDOW) return Promise.resolve({ error: 'STALE' });
    return Promise.all(b.items.map(function (it) { return checkItem(it, anchorCheck); })).then(function (rs) {
      var items = [], excluded = [];
      rs.forEach(function (r, i) { if (r.ok) items.push(Object.assign({}, b.items[i], { openhash: r.openhash })); else excluded.push({ error: r.error }); });
      excluded = excluded.concat(Array(Number(b.excluded) > 0 ? Number(b.excluded) : 0).fill({ error: 'PDV_EXCLUDED' }));   // PDV 가 검증 단계에서 뺀 것도 건수로 보인다
      return { side: b.side, case: b.case, items: items, excluded: excluded };
    });
  }

  return { verifyBundle: verifyBundle, checkItem: checkItem, canonical: canonical, orgId: orgId, verifySig: verifySig };
});

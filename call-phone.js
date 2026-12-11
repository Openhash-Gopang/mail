/* call-phone.js — 나비 전화 카드: 기관·부서 이름으로 전화번호를 찾는다(2026-12-11).
 * 자료: 나비웹 기관 목록(assets/agency-codes.json) — { 코드: { n: '제주시청 도시건설국 건축과', t: '064-728-3650', … } }.
 * 목록의 번호는 참고용이다 — 카드는 "확인 필요"로 보여 주고, 사용자가 고칠 수 있게 입력칸에 채운다. */
(function (root) {
  'use strict';
  function nz(s) { return String(s == null ? '' : s).replace(/\s+/g, ''); }
  function fmt(code) { var m = /^(02)(\d{3,4})(\d{4})$/.exec(code) || /^(0\d{2})(\d{3,4})(\d{4})$/.exec(code); return m ? m[1] + '-' + m[2] + '-' + m[3] : ''; }
  /** idx 에서 agency·dept 에 맞는 후보를 최대 3개 돌려준다 — [{ name, phone, exact }]. 번호가 없는 항목은 뺀다. */
  function findPhones(idx, agency, dept) {
    var a = nz(agency), d = nz(dept), out = [];
    if (!idx || typeof idx !== 'object' || (!a && !d)) return out;
    var aKeys = a ? [a] : [];
    if (a.length > 2 && /청$/.test(a)) aKeys.push(a.replace(/청$/, ''));
    Object.keys(idx).forEach(function (k) {
      var e = idx[k]; if (!e || typeof e.n !== 'string') return;
      var ph = typeof e.t === 'string' && /\d{2,4}-?\d{3,4}-?\d{4}/.test(e.t) ? e.t : fmt(k);   // t 가 없으면 코드(=전화번호 숫자)를 쓴다
      if (!ph) return;
      var n = nz(e.n), full = n + nz(e.k);   // 부서 이름만 있는 항목(예: 농축산식품국)은 소속(k)에서 기관을 찾는다
      if (aKeys.length && !aKeys.some(function (x) { return full.indexOf(x) >= 0; })) return;
      if (d && n.indexOf(d) < 0) return;
      var exact = d ? n.slice(-d.length) === d : n === a;
      out.push({ name: e.n, phone: ph, exact: exact, len: n.length });
    });
    out.sort(function (x, y) { return (y.exact - x.exact) || (x.len - y.len); });
    return out.slice(0, 3).map(function (x) { return { name: x.name, phone: x.phone, exact: x.exact }; });
  }
  var api = { findPhones: findPhones };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.CallPhone = api;
})(typeof window !== 'undefined' ? window : globalThis);

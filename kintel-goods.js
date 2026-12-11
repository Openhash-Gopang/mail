/* K-Intel 상품 DB — 지식재산처 고시상품명칭(니스 분류, 류·상품명·유사군코드)을 읽어 두고, 변리사 AI 가 지정상품을 확인하는 데 쓴다.
 * 데이터는 사용자의 나비웹 도우미가 지식재산처 누리집에서 받아 온 엑셀(.xlsx)을 이 브라우저에서 읽어 만든다(서버로 보내지 않는다).
 *  - ingest(buffer, meta): xlsx → 항목 { c: 류, n: 상품명, k: 유사군코드, b: 비고 } 표 → 저장(IndexedDB, 없으면 메모리) + 요약(localStorage)
 *  - status(): { has, label, count, fetchedAt, ageDays, stale } — 오래되면(기본 35일) stale
 *  - check(text): "9류: a, b" 형식의 지정상품 칸을 고시 명칭과 대조 → 일치 / 다른 류 / 비슷한 명칭 / 없음
 *  - lookup(text): 사용자의 말에서 고시 명칭을 찾아 준다(말에 그대로 들어 있거나 비슷한 것)
 *  - describe(goodsText, userText): 변리사 AI 에 붙일 한국어 요약
 * 엑셀 표의 머리글은 이름으로 찾는다(류/상품명/유사군/비고). 머리글이 없으면 "류 숫자 + 명칭 + 유사군코드" 모양의 줄을 찾는다.
 * 전역: window.KintelGoods. 브라우저의 DecompressionStream 이 필요하다(Chrome·Edge·Safari 최신판). */
(function (root) {
  'use strict';
  var META_KEY = 'kintel-goods-meta', IDB_NAME = 'kintel-goods', STALE_DAYS = 35, MIN_ITEMS = 500;
  var db = null, idx = null, memMeta = null;

  /* ---------- xlsx 읽기(zip + 최소 XML) ---------- */
  function u16(b, o) { return b[o] | (b[o + 1] << 8); }
  function u32(b, o) { return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0; }
  async function inflateRaw(bytes) {
    var ds = new DecompressionStream('deflate-raw');
    var s = new Blob([bytes]).stream().pipeThrough(ds);
    return new Uint8Array(await new Response(s).arrayBuffer());
  }
  function zipEntries(buf) {
    var b = new Uint8Array(buf), e = -1, i;
    for (i = b.length - 22; i >= Math.max(0, b.length - 66000); i--) { if (u32(b, i) === 0x06054b50) { e = i; break; } }
    if (e < 0) throw new Error('엑셀(.xlsx) 파일이 아닙니다');
    var n = u16(b, e + 10), o = u32(b, e + 16), out = {};
    for (i = 0; i < n; i++) {
      if (u32(b, o) !== 0x02014b50) throw new Error('zip 목록이 깨졌습니다');
      var method = u16(b, o + 10), csize = u32(b, o + 20), nlen = u16(b, o + 28), xlen = u16(b, o + 30), clen = u16(b, o + 32), lho = u32(b, o + 42);
      var name = new TextDecoder('utf-8').decode(b.subarray(o + 46, o + 46 + nlen));
      var ln = u16(b, lho + 26), lx = u16(b, lho + 28), ds = lho + 30 + ln + lx;
      out[name] = { method: method, data: b.subarray(ds, ds + csize) };
      o += 46 + nlen + xlen + clen;
    }
    return out;
  }
  async function entryText(ent) {
    if (!ent) return '';
    var bytes = ent.method === 0 ? ent.data : ent.method === 8 ? await inflateRaw(ent.data) : null;
    if (!bytes) throw new Error('지원하지 않는 압축 방식입니다');
    return new TextDecoder('utf-8').decode(bytes);
  }
  function unent(s) {
    return String(s).replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, function (m, g) {
      if (g[0] === '#') return String.fromCodePoint(g[1] === 'x' ? parseInt(g.slice(2), 16) : parseInt(g.slice(1), 10));
      return { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }[g];
    });
  }
  function tText(xml) { // <t>…</t> 조각을 이어 붙인다(읽기 발음 <rPh> 는 뺀다)
    var s = xml.replace(/<rPh[\s\S]*?<\/rPh>/g, ''), r = '', m, re = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g;
    while ((m = re.exec(s))) r += m[1];
    return unent(r);
  }
  function colIdx(ref) { var m = /^([A-Z]+)/.exec(ref), n = 0; if (!m) return 0; for (var i = 0; i < m[1].length; i++) n = n * 26 + (m[1].charCodeAt(i) - 64); return n - 1; }
  function sharedStrings(xml) { var out = [], m, re = /<si(?:\s[^>]*)?>([\s\S]*?)<\/si>/g; while ((m = re.exec(xml))) out.push(tText(m[1])); return out; }
  function sheetRows(xml, ss) {
    var rows = [], rm, rre = /<row\b[^>]*>([\s\S]*?)<\/row>/g;
    while ((rm = rre.exec(xml))) {
      var cells = [], cm, cre = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
      while ((cm = cre.exec(rm[1]))) {
        var at = cm[1], inner = cm[2] || '', ref = (/\br="([A-Z]+\d+)"/.exec(at) || [])[1] || '', t = (/\bt="(\w+)"/.exec(at) || [])[1] || 'n', v = '';
        if (t === 'inlineStr') v = tText(inner);
        else { var vm = /<v>([\s\S]*?)<\/v>/.exec(inner); v = vm ? unent(vm[1]) : ''; if (t === 's') v = ss[parseInt(v, 10)] || ''; }
        cells[colIdx(ref)] = String(v).trim();
      }
      for (var i = 0; i < cells.length; i++) if (cells[i] == null) cells[i] = '';
      rows.push(cells);
    }
    return rows;
  }
  /* ---------- 표 → 항목 ---------- */
  function clsOf(v) { var m = /(\d{1,2})/.exec(String(v || '')); var n = m ? parseInt(m[1], 10) : 0; return n >= 1 && n <= 45 ? n : 0; }
  function headerMap(row) {
    var map = { c: -1, n: -1, k: -1, b: -1 };
    row.forEach(function (h, i) {
      h = String(h || '').replace(/\s+/g, '');
      if (!h) return;
      if (map.k < 0 && /유사군/.test(h)) map.k = i;
      else if (map.b < 0 && /비고|설명/.test(h)) map.b = i;
      else if (map.c < 0 && /^(상품|서비스)?류(구분)?$|니스류|분류류|^류$/.test(h)) map.c = i;
      else if (map.n < 0 && /상품명|명칭|지정상품|서비스업명|^상품$/.test(h) && !/영문|english|일문|중문/i.test(h)) map.n = i;
    });
    return map;
  }
  function tableItems(rows) {
    var out = [], hdr = -1, map = null, i;
    for (i = 0; i < Math.min(rows.length, 40); i++) { var m = headerMap(rows[i] || []); if (m.n >= 0 && m.c >= 0) { hdr = i; map = m; break; } }
    var lastC = 0;
    if (map) {
      for (i = hdr + 1; i < rows.length; i++) {
        var r = rows[i] || [], c = clsOf(r[map.c]) || lastC, n = String(r[map.n] || '').trim();
        if (clsOf(r[map.c])) lastC = c;
        if (!c || !n) continue;
        out.push({ c: c, n: n, k: map.k >= 0 ? String(r[map.k] || '').trim() : '', b: map.b >= 0 ? String(r[map.b] || '').trim() : '' });
      }
      return out;
    }
    // 머리글이 없으면: 줄마다 류 숫자(1~45)·명칭(한글)·유사군코드(S/G+숫자)를 찾는다
    rows.forEach(function (r) {
      var c = 0, n = '', k = '';
      (r || []).forEach(function (v) {
        v = String(v || '').trim(); if (!v) return;
        if (!k && /^[SG]\d{2,}[A-Za-z0-9,;\s]*$/.test(v)) k = v;
        else if (!c && /^(제)?\d{1,2}(류)?$/.test(v) && clsOf(v)) c = clsOf(v);
        else if (!n && /[가-힣]/.test(v)) n = v;
      });
      if (c && n) out.push({ c: c, n: n, k: k, b: '' });
    });
    return out;
  }
  async function parseXlsx(buf) {
    var z = zipEntries(buf), names = Object.keys(z), ss = sharedStrings(await entryText(z['xl/sharedStrings.xml']));
    var sheets = names.filter(function (n) { return /^xl\/worksheets\/sheet\d+\.xml$/.test(n); }).sort(function (a, b) { return parseInt(a.replace(/\D/g, ''), 10) - parseInt(b.replace(/\D/g, ''), 10); });
    if (!sheets.length) throw new Error('엑셀에서 시트를 찾지 못했습니다');
    var seen = {}, items = [], bySheet = [];
    for (var s = 0; s < sheets.length; s++) {
      var got = tableItems(sheetRows(await entryText(z[sheets[s]]), ss)), add = 0;
      got.forEach(function (it) { var key = it.c + '|' + norm(it.n); if (seen[key]) return; seen[key] = 1; items.push(it); add++; });
      bySheet.push(add);
    }
    return { items: items, sheets: bySheet };
  }
  /* ---------- 이름 비교 ---------- */
  function norm(s) { return String(s || '').toLowerCase().replace(/[\s·ㆍ,;，、.()（）\[\]"'“”‘’]/g, ''); }
  function bigrams(s) { var o = {}, n = 0; for (var i = 0; i < s.length - 1; i++) { var g = s.substr(i, 2); if (!o[g]) { o[g] = 1; n++; } } return { set: o, n: n }; }
  function index() {
    if (idx || !db) return idx;
    var exact = {}, inv = {}, bg = [];
    db.items.forEach(function (it, i) {
      var k = norm(it.n); (exact[k] = exact[k] || []).push(i);
      var b = bigrams(k); bg[i] = b.n;
      Object.keys(b.set).forEach(function (g) { (inv[g] = inv[g] || []).push(i); });
    });
    idx = { exact: exact, inv: inv, bg: bg };
    return idx;
  }
  function near(name, limit, cls) {
    var I = index(), k = norm(name), qb = bigrams(k), cnt = {}, out = [];
    if (!I || !k) return out;
    Object.keys(qb.set).forEach(function (g) { (I.inv[g] || []).forEach(function (i) { cnt[i] = (cnt[i] || 0) + 1; }); });
    Object.keys(cnt).forEach(function (i) {
      var it = db.items[i]; if (cls && it.c !== cls) return;
      var dice = (2 * cnt[i]) / (qb.n + I.bg[i] || 1), nk = norm(it.n), sub = nk.indexOf(k) >= 0 || k.indexOf(nk) >= 0;
      if (dice >= 0.5 || (sub && k.length >= 4)) out.push({ it: it, score: dice + (sub ? 0.15 : 0) });
    });
    out.sort(function (a, b) { return b.score - a.score; });
    return out.slice(0, limit || 3).map(function (x) { return x.it; });
  }
  /* ---------- 지정상품 칸 읽기·검증 ---------- */
  function parseGoodsField(text) {
    var out = [], cur = 0;
    String(text || '').split(/\r?\n/).forEach(function (line) {
      line = line.trim(); if (!line) return;
      var m = /^(?:제\s*)?(\d{1,2})\s*류\s*[:：\-–]?\s*(.*)$/.exec(line);
      if (m && clsOf(m[1])) { cur = clsOf(m[1]); line = m[2]; }
      line.split(/[,;，、]/).forEach(function (p) { p = p.trim().replace(/[.。]$/, ''); if (p) out.push({ c: cur, n: p }); });
    });
    return out;
  }
  function check(text) {
    var res = [], I = index();
    parseGoodsField(text).forEach(function (g) {
      if (!I) { res.push({ c: g.c, n: g.n, state: 'nodb' }); return; }
      var hit = (I.exact[norm(g.n)] || []).map(function (i) { return db.items[i]; });
      var same = hit.filter(function (x) { return x.c === g.c; })[0];
      if (same) return res.push({ c: g.c, n: g.n, state: 'ok', k: same.k });
      if (hit.length) return res.push({ c: g.c, n: g.n, state: g.c ? 'wrongcls' : 'nocls', classes: hit.map(function (x) { return x.c; }), k: hit[0].k });
      res.push({ c: g.c, n: g.n, state: 'none', near: near(g.n, 3, g.c) });
    });
    return res;
  }
  function lookup(userText) {
    var I = index(), out = [], seen = {};
    if (!I) return out;
    var t = String(userText || '');
    t.split(/[\n,;，、.。:：()（）"“”?？!！]|(?:\s{2,})/).forEach(function (p) {
      p = p.trim(); if (p.length < 4 || p.length > 30) return;
      var ex = I.exact[norm(p)];
      if (ex) ex.forEach(function (i) { var it = db.items[i], key = it.c + it.n; if (!seen[key]) { seen[key] = 1; out.push({ q: p, it: it, exact: true }); } });
      else near(p, 2).forEach(function (it) { var key = it.c + it.n; if (!seen[key]) { seen[key] = 1; out.push({ q: p, it: it, exact: false }); } });
    });
    return out.slice(0, 12);
  }
  /* ---------- 저장 ---------- */
  function idbOpen() {
    return new Promise(function (res, rej) {
      if (typeof indexedDB === 'undefined') return rej(new Error('no idb'));
      var r = indexedDB.open(IDB_NAME, 1);
      r.onupgradeneeded = function () { r.result.createObjectStore('kv'); };
      r.onsuccess = function () { res(r.result); }; r.onerror = function () { rej(r.error); };
    });
  }
  function idbPut(v) { return idbOpen().then(function (d) { return new Promise(function (res, rej) { var tx = d.transaction('kv', 'readwrite'); tx.objectStore('kv').put(v, 'db'); tx.oncomplete = function () { res(); }; tx.onerror = function () { rej(tx.error); }; }); }); }
  function idbGet() { return idbOpen().then(function (d) { return new Promise(function (res, rej) { var q = d.transaction('kv').objectStore('kv').get('db'); q.onsuccess = function () { res(q.result || null); }; q.onerror = function () { rej(q.error); }; }); }); }
  function saveMeta(m) { memMeta = m; try { localStorage.setItem(META_KEY, JSON.stringify(m)); } catch (e) { /* 메모리에만 */ } }
  function loadMeta() { if (memMeta) return memMeta; try { var s = localStorage.getItem(META_KEY); if (s) memMeta = JSON.parse(s); } catch (e) { /* 없음 */ } return memMeta; }
  function load() {
    if (db) return Promise.resolve(db);
    return idbGet().then(function (v) { if (v && v.items) { db = v; idx = null; } return db; }).catch(function () { return db; });
  }
  async function ingest(buf, meta) {
    var p = await parseXlsx(buf), cl = {}; p.items.forEach(function (x) { cl[x.c] = 1; });
    if (p.items.length < MIN_ITEMS || Object.keys(cl).length < 5) throw new Error('고시상품명칭 표로 읽지 못했습니다(읽은 항목 ' + p.items.length + '개). 파일이 맞는지 확인해 주세요.');
    meta = meta || {};
    var m = { label: String(meta.label || meta.name || '고시상품명칭'), fileName: String(meta.name || ''), count: p.items.length, classes: Object.keys(cl).length, fetchedAt: Date.now(), withCode: p.items.filter(function (x) { return x.k; }).length };
    db = { meta: m, items: p.items }; idx = null; saveMeta(m);
    try { await idbPut(db); } catch (e) { m.memoryOnly = true; }
    return m;
  }
  function status(now) {
    var m = (db && db.meta) || loadMeta();
    if (!m) return { has: false, stale: true };
    var age = Math.floor(((now || Date.now()) - m.fetchedAt) / 86400000);
    return { has: true, label: m.label, count: m.count, classes: m.classes, withCode: m.withCode, fetchedAt: m.fetchedAt, ageDays: age, stale: age > STALE_DAYS, memoryOnly: !!m.memoryOnly, loaded: !!db };
  }
  function ymd(t) { var d = new Date(t); return d.getFullYear() + '.' + (d.getMonth() + 1) + '.' + d.getDate(); }
  function describe(goodsText, userText) {
    var s = status(), L = [];
    if (!s.has) L.push('상품 DB: 없음(고시상품명칭을 아직 받아 오지 않았다)');
    else L.push('상품 DB: ' + s.label + ' ' + s.count + '개 항목, ' + ymd(s.fetchedAt) + ' 갱신(' + s.ageDays + '일 전)' + (s.stale ? ' — 오래됨, 갱신 필요' : '') + (s.loaded ? '' : ' — 아직 이 화면에 불러오지 않음'));
    if (!db) return L.join('\n');
    var ck = check(goodsText);
    if (ck.length) {
      L.push('[지정상품 검증] 화면의 지정상품 칸을 고시 명칭과 대조한 결과:');
      ck.slice(0, 14).forEach(function (r) {
        var h = (r.c ? r.c + '류 ' : '류 없음 ') + '«' + r.n + '»';
        if (r.state === 'ok') L.push('- 일치: ' + h + (r.k ? ' (유사군 ' + r.k + ')' : ''));
        else if (r.state === 'wrongcls' || r.state === 'nocls') L.push('- 고시 명칭이지만 류가 다름: ' + h + ' → ' + r.classes.join('·') + '류 상품');
        else L.push('- 고시 명칭에 없음: ' + h + (r.near && r.near.length ? ' / 비슷한 고시 명칭: ' + r.near.map(function (x) { return x.c + '류 ' + x.n + (x.k ? ' (' + x.k + ')' : ''); }).join(' ; ') : ''));
      });
      if (ck.length > 14) L.push('- (그 밖 ' + (ck.length - 14) + '개는 생략)');
    }
    var lk = lookup(userText);
    if (lk.length) { L.push('[사용자의 말과 맞는 고시 명칭]'); lk.forEach(function (x) { L.push('- ' + (x.exact ? '그대로 일치' : '비슷함') + ' «' + x.q + '» → ' + x.it.c + '류 ' + x.it.n + (x.it.k ? ' (유사군 ' + x.it.k + ')' : '')); }); }
    return L.join('\n');
  }
  var api = { parseXlsx: parseXlsx, ingest: ingest, load: load, status: status, check: check, lookup: lookup, describe: describe, parseGoodsField: parseGoodsField, near: function (n, l, c) { return near(n, l, c); }, norm: norm, STALE_DAYS: STALE_DAYS, MIN_ITEMS: MIN_ITEMS, _reset: function () { db = null; idx = null; memMeta = null; } };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.KintelGoods = api;
})(typeof window !== 'undefined' ? window : globalThis);

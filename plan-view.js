/* plan-view.js — 일머리 SP 계획서(구조형)를 "예시"와 같은 대시보드로 그린다 (2026-12-09, 주피터 지시)
 *
 * 계획서 글 형식(SP 가 ~~~plan 안에 쓴다). 옛 형식(체크 목록만)도 그대로 읽는다.
 *   ## 할 일
 *   구분: 개업 준비 › 기반 확정          ← 섹션 › 블록 (블록은 생략 가능). 다음 구분이 나올 때까지 이어진다.
 *   - [ ] 항목 이름 | ~2026-12-20         ← 체크 줄: 다른 모듈(task-home 등)이 읽는 그 줄 그대로
 *     · 사이트: 어디서(경영 지원 AI, 정부24 …)
 *     · 주체: 누가(AI / 사용자 / 둘 다 …)
 *     · 선행: 먼저 끝나야 할 항목
 *     · 입력: 받는 것      · 산출: 내는 것
 *     · 내용: 한두 문장     · 승인: 사용자 승인이 필요한 일과 이유(없으면 "없음")
 * 화면: 대시보드(섹션·블록·진행 막대·항목 줄) → 항목을 누르면 상세 → "계획서로 돌아가기".
 * 구조형이 아니면(구분·세부 줄이 하나도 없으면) isStructured() 가 false 라서 옛 화면이 그린다.
 */
(function (root) {
  'use strict';
  var FIELDS = ['사이트', '주체', '선행', '입력', '산출', '승인'];
  var KNOWN = FIELDS.concat(['내용']);
  var CHK = /^\s*[-*]\s*\[( |x|X)\]\s*(.*)$/;
  var DET = /^\s+[·•\-*]\s*([^:：\s][^:：]{0,5})\s*[:：]\s*(.*)$/;
  var GRP = /^\s*구분\s*[:：]\s*(.+?)\s*$/;

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function dateIn(s) { var m = /(\d{4}-\d{2}-\d{2})/.exec(s || ''); return m ? m[1] : ''; }

  /** 계획서 글 → { head, groups:[{sec, blk, items:[{line, done, name, due, d:{…}}]}], rest:{절이름:[줄]} } */
  function parse(text) {
    var lines = String(text || '').replace(/\r/g, '').split('\n');
    var head = {}, groups = [], rest = {}, sec = '', cur = null, last = null, structured = false, i, l, m;
    for (i = 0; i < lines.length; i++) {
      l = lines[i];
      if ((m = /^#\s*과제\s*[:：]\s*(.+)$/.exec(l.trim()))) { head.title = m[1].trim(); continue; }
      if ((m = /^##\s+(.*)$/.exec(l.trim()))) { sec = m[1].trim(); rest[sec] = rest[sec] || []; cur = null; last = null; continue; }
      if (!sec) { if ((m = /^([^:：]{1,10})\s*[:：]\s*(.+)$/.exec(l.trim()))) head[m[1].trim()] = m[2].trim(); continue; }
      if (sec !== '할 일') { if (l.trim()) rest[sec].push(l); continue; }
      if ((m = GRP.exec(l))) {
        var parts = m[1].split(/\s*[›>»/]\s*/);
        cur = { sec: (parts[0] || '').trim(), blk: parts.slice(1).join(' › ').trim(), items: [] };
        groups.push(cur); last = null; structured = true; continue;
      }
      if ((m = CHK.exec(l))) {
        if (!cur) { cur = { sec: '', blk: '', items: [] }; groups.push(cur); }
        var p = m[2].split('|');
        last = { line: i, done: m[1] !== ' ', name: p[0].trim(), due: dateIn(p.slice(1).join('|')), d: {} };
        cur.items.push(last); continue;
      }
      if (last && (m = DET.exec(l)) && KNOWN.indexOf(m[1].trim()) >= 0) { last.d[m[1].trim()] = m[2].trim(); structured = true; continue; }
      if (l.trim()) rest['할 일'].push(l);
    }
    return { head: head, groups: groups, rest: rest, structured: structured };
  }
  function isStructured(text) { return parse(text).structured; }

  function count(items) { var d = 0; items.forEach(function (x) { if (x.done) d++; }); return { done: d, total: items.length }; }
  function allItems(P) { var a = []; P.groups.forEach(function (g) { a = a.concat(g.items); }); return a; }
  function nextItem(P) { var a = allItems(P); for (var i = 0; i < a.length; i++) if (!a[i].done) return a[i]; return null; }

  var CSS = '.pv{font-size:14px;line-height:1.55;color:var(--txt,#1f1f1f);--pv-line:#c4c7c5;--pv-ink2:#444746;--pv-tone:#e9eef6;--pv-blue:#0b57d0;--pv-green:#146c2e;--pv-fill:#0f5223;--pv-track:#c4eed0}' +
    '.pv *{box-sizing:border-box}.pv button{font:inherit;color:inherit}' +
    '.pv-title{margin:0 0 4px;font-size:20px;font-weight:500;line-height:1.3}' +
    '.pv-meta{display:grid;grid-template-columns:max-content 1fr;gap:2px 14px;margin:8px 0 12px;padding:10px 14px;border-radius:12px;background:var(--pv-tone)}' +
    '.pv-meta dt{color:var(--pv-ink2)}.pv-meta dd{margin:0}' +
    '.pv-sec{margin:16px 0 6px;font-size:16px;font-weight:500}.pv-sec small{margin-left:8px;font-size:14px;font-weight:400;color:var(--pv-ink2)}' +
    '.pv-blk{margin:0 0 10px;border:1px solid var(--pv-line);border-radius:12px;background:var(--sur,#fff);overflow:hidden}' +
    '.pv-bh{padding:10px 14px 8px}.pv-bt{font-weight:500}.pv-bs{display:flex;align-items:center;gap:10px;margin-top:4px;color:var(--pv-ink2)}' +
    '.pv-pr{flex:0 0 120px;height:4px;border-radius:2px;background:var(--pv-track);overflow:hidden}.pv-pr i{display:block;height:100%;background:var(--pv-fill)}' +
    '.pv-it{display:flex;align-items:center;gap:10px;padding:0 14px;border-top:1px solid #e3e3e3;min-height:44px}' +
    '.pv-mk{flex:none;width:22px;height:22px;padding:0;border:0;background:none;cursor:pointer;display:grid;place-items:center}' +
    '.pv-mk::before{content:"";width:18px;height:18px;border-radius:50%;border:2px solid #747775;background:#fff}' +
    '.pv-it.is-done .pv-mk::before{border-color:var(--pv-green);background:var(--pv-green) url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' viewBox=\'0 0 24 24\'%3E%3Cpath fill=\'%23fff\' d=\'M9.5 16.2 5.3 12l-1.4 1.4 5.6 5.6L20.1 8.4 18.7 7z\'/%3E%3C/svg%3E") center/16px no-repeat}' +
    '.pv-nm{flex:1;min-width:0;padding:8px 0;border:0;background:none;text-align:left;cursor:pointer;color:inherit}' +
    '.pv-nm:hover{text-decoration:underline}' +
    '.pv-it.is-done .pv-nm{color:var(--pv-ink2)}' +
    '.pv-ch{flex:none;max-width:38%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:1px 8px;border-radius:999px;background:#f0f4f9;color:var(--pv-ink2)}' +
    '.pv-du{flex:none;color:var(--pv-ink2);white-space:nowrap}.pv-du.soon{color:#8a5a00}.pv-du.late{color:#b42318}' +
    '.pv-it.nxt .pv-nm{color:var(--pv-blue);font-weight:500;animation:pvb 1.1s ease-in-out infinite}' +
    '.pv-it.nxt .pv-mk::before{border-color:var(--pv-blue);animation:pvr 1.1s ease-in-out infinite}' +
    '.pv-it.nxt .pv-nm:hover,.pv-it.nxt:hover .pv-mk::before{animation:none}' +
    '@keyframes pvb{0%,100%{opacity:1}50%{opacity:.25}}@keyframes pvr{0%,100%{box-shadow:0 0 0 0 rgba(11,87,208,.45)}50%{box-shadow:0 0 0 6px rgba(11,87,208,0)}}' +
    '@media (prefers-reduced-motion:reduce){.pv-it.nxt .pv-nm,.pv-it.nxt .pv-mk::before{animation:none}}' +
    '.pv-hint{margin:0 0 10px;padding:8px 14px;border-radius:12px;background:var(--pv-tone);color:var(--pv-ink2)}' +
    '.pv-back{display:inline-flex;align-items:center;gap:4px;margin:0 0 8px;padding:6px 14px 6px 8px;border:1px solid var(--pv-line);border-radius:999px;background:none;cursor:pointer}' +
    '.pv-back:hover{background:#f0f4f9}.pv-crumb{margin:0 0 4px;color:var(--pv-ink2)}' +
    '.pv-dt{display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin:0 0 6px}.pv-dt h4{margin:0;font-size:20px;font-weight:500}' +
    '.pv-pill{padding:1px 10px;border-radius:999px;background:#f0f4f9;color:var(--pv-ink2)}.pv-pill.ok{background:#c4eed0;color:#0a3d1c}' +
    '.pv-desc{margin:0 0 10px}' +
    '.pv-f{display:grid;grid-template-columns:max-content 1fr;gap:0;margin:0 0 12px;border:1px solid var(--pv-line);border-radius:12px;overflow:hidden}' +
    '.pv-f dt,.pv-f dd{margin:0;padding:8px 14px;border-top:1px solid #e3e3e3}.pv-f dt:first-of-type,.pv-f dd:first-of-type{border-top:0}' +
    '.pv-f dt{color:var(--pv-ink2);background:#f8fafd}' +
    '.pv .pv-ok{display:inline-flex;align-items:center;min-height:36px;padding:0 18px;border:0;border-radius:999px;background:var(--pv-blue);color:#fff;cursor:pointer}' +
    '.pv .pv-ok.undo{background:none;border:1px solid var(--pv-line);color:inherit}' +
    '.pv .pv-call{display:inline-flex;align-items:center;min-height:36px;margin:0 8px 8px 0;padding:0 16px;border:1px solid var(--pv-blue);border-radius:999px;background:#fff;color:var(--pv-blue);cursor:pointer}.pv .pv-call:hover{background:#e9eef6}.pv-calls{margin:0 0 4px}' +
    '.pv-more h5{margin:14px 0 4px;font-size:14px;font-weight:500}.pv-more ul{margin:0;padding-left:20px}';

  function due(d, done) {
    if (!d) return '';
    if (done) return '<span class="pv-du">' + esc(d.slice(5)) + ' 완료</span>';
    var n = Math.round((Date.parse(d) - Date.parse(today())) / 864e5);
    if (isNaN(n)) return '';
    return '<span class="pv-du' + (n < 0 ? ' late' : n <= 3 ? ' soon' : '') + '" title="' + esc(d) + '">' + (n < 0 ? 'D+' + (-n) + ' 지남' : n === 0 ? '오늘' : 'D-' + n) + '</span>';
  }
  function today() { var d = new Date(), p = function (n) { return String(n).padStart(2, '0'); }; return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); }

  function bar(c) { return '<span class="pv-pr" aria-hidden="true"><i style="width:' + (c.total ? Math.round(c.done / c.total * 100) : 0) + '%"></i></span>'; }

  function restHtml(P) {
    var out = '';
    ['수단', '위험', '기록', '종료 기록'].forEach(function (k) {
      var ls = (P.rest[k] || []).filter(function (x) { return x.trim(); });
      if (!ls.length) return;
      out += '<h5>' + esc(k) + '</h5><ul>' + ls.map(function (x) { return '<li>' + esc(x.replace(/^\s*[-*]\s*/, '')) + '</li>'; }).join('') + '</ul>';
    });
    return out ? '<div class="pv-more">' + out + '</div>' : '';
  }

  /** 대시보드 */
  function dashHtml(P) {
    var h = P.head, nx = nextItem(P), all = allItems(P), c = count(all), out = '<h4 class="pv-title">' + esc(h.title || '과제 계획서') + '</h4>';
    var meta = [['종류', h['종류']], ['목적', h['목적']], ['성공 기준', h['성공 기준']], ['마감', h['마감']], ['상태', h['상태']], ['판정', h['판정']]].filter(function (x) { return x[1]; });
    if (meta.length) out += '<dl class="pv-meta">' + meta.map(function (x) { return '<dt>' + esc(x[0]) + '</dt><dd>' + esc(x[1]) + '</dd>'; }).join('') + '</dl>';
    out += '<p class="pv-hint">' + (nx ? '다음 항목(파란색)을 눌러 내용을 확인하고, 끝나면 완료로 표시하세요. · ' : '모든 항목을 마쳤습니다. · ') + c.done + ' / ' + c.total + ' 완료</p>';
    var curSec = null, secItems = {};
    P.groups.forEach(function (g) { secItems[g.sec] = (secItems[g.sec] || []).concat(g.items); });
    P.groups.forEach(function (g) {
      if (g.sec !== curSec) { curSec = g.sec; if (g.sec) { var sc = count(secItems[g.sec]); out += '<h5 class="pv-sec">' + esc(g.sec) + '<small>' + sc.done + ' / ' + sc.total + ' 완료</small></h5>'; } }
      var gc = count(g.items);
      out += '<div class="pv-blk">' + (g.blk ? '<div class="pv-bh"><div class="pv-bt">' + esc(g.blk) + '</div><div class="pv-bs">' + bar(gc) + '<span>' + gc.done + ' / ' + gc.total + ' 완료</span></div></div>' : '');
      g.items.forEach(function (x) {
        out += '<div class="pv-it' + (x.done ? ' is-done' : '') + (nx && nx.line === x.line ? ' nxt' : '') + '">' +
          '<button type="button" class="pv-mk" data-pv-chk="' + x.line + '" aria-label="' + esc(x.name) + (x.done ? ' — 완료함, 누르면 되돌림' : ' — 누르면 완료로 표시') + '"></button>' +
          '<button type="button" class="pv-nm" data-pv-open="' + x.line + '">' + esc(x.name) + '</button>' +
          (x.d['사이트'] ? '<span class="pv-ch">' + esc(x.d['사이트']) + '</span>' : '') + due(x.due, x.done) + '</div>';
      });
      out += '</div>';
    });
    return out + restHtml(P);
  }

  /** 항목 상세 */
  function detHtml(P, line, calls) {
    var x = null, g = null;
    P.groups.forEach(function (gg) { gg.items.forEach(function (it) { if (it.line === line) { x = it; g = gg; } }); });
    if (!x) return dashHtml(P);
    var out = '<button type="button" class="pv-back" data-pv-back="1">‹ 계획서로 돌아가기</button>';
    out += '<div class="pv-crumb">' + esc([g.sec, g.blk].filter(Boolean).join(' › ')) + '</div>';
    out += '<div class="pv-dt"><h4>' + esc(x.name) + '</h4><span class="pv-pill' + (x.done ? ' ok' : '') + '">' + (x.done ? '완료' : '예정') + '</span>' + (x.due ? due(x.due, x.done) : '') + '</div>';
    if (x.d['내용']) out += '<p class="pv-desc">' + esc(x.d['내용']) + '</p>';
    var f = FIELDS.filter(function (k) { return x.d[k]; });
    if (f.length) out += '<dl class="pv-f">' + f.map(function (k) { return '<dt>' + esc(k) + '</dt><dd>' + esc(x.d[k]) + '</dd>'; }).join('') + '</dl>';
    var cl = calls ? calls(x) : [];
    if (cl.length) out += '<div class="pv-calls">' + cl.map(function (c, i) { return '<button type="button" class="pv-call" data-pv-call="' + i + '" data-pv-line="' + x.line + '">' + esc(c.label) + '</button>'; }).join('') + '</div>';
    out += '<button type="button" class="pv-ok' + (x.done ? ' undo' : '') + '" data-pv-chk="' + x.line + '" data-pv-stay="1">' + (x.done ? '완료 취소' : '완료로 표시') + '</button>';
    return out;
  }

  function html(text, openLine) {
    var P = parse(text);
    return '<div class="pv">' + (openLine != null ? detHtml(P, openLine) : dashHtml(P)) + '</div>';
  }

  function ensureStyle(doc) {
    if (!doc || doc.getElementById('pv-style')) return;
    var s = doc.createElement('style'); s.id = 'pv-style'; s.textContent = CSS; (doc.head || doc.documentElement).appendChild(s);
  }

  /** el 안에 그린다. opts.onToggle(줄 번호) 는 체크 바꾸기를 호출한 쪽이 글에 반영한다. 돌려주는 값: {done, total, next} */
  function paint(el, text, opts) {
    ensureStyle(el.ownerDocument);
    el._pv = el._pv || { open: null }; el._pvText = text; el._pvOpts = opts || {};
    var P = parse(text);
    if (el._pv.open != null && !allItems(P).some(function (x) { return x.line === el._pv.open; })) el._pv.open = null;
    el.innerHTML = '<div class="pv">' + (el._pv.open != null ? detHtml(P, el._pv.open, el._pvOpts.calls) : dashHtml(P)) + '</div>';
    if (!el._pvBound) {
      el._pvBound = true;
      el.addEventListener('click', function (e) {
        var t = e.target && e.target.closest ? e.target.closest('[data-pv-open],[data-pv-chk],[data-pv-back],[data-pv-call]') : null; if (!t || !el.contains(t)) return;
        if (t.hasAttribute('data-pv-back')) { el._pv.open = null; paint(el, el._pvText, el._pvOpts); el.scrollTop = 0; return; }
        if (t.hasAttribute('data-pv-call')) { if (el._pvOpts.onCall) el._pvOpts.onCall(+t.getAttribute('data-pv-line'), +t.getAttribute('data-pv-call')); return; }
        if (t.hasAttribute('data-pv-open')) { el._pv.open = +t.getAttribute('data-pv-open'); paint(el, el._pvText, el._pvOpts); el.scrollTop = 0; return; }
        var line = +t.getAttribute('data-pv-chk');
        if (!t.hasAttribute('data-pv-stay')) el._pv.open = null;   // 상세에서 누른 완료 표시는 상세에 머문다(바뀐 모습을 바로 본다)
        if (el._pvOpts.onToggle) el._pvOpts.onToggle(line);
      });
    }
    var all = allItems(P), c = count(all), nx = nextItem(P);
    return { done: c.done, total: c.total, next: nx ? nx.name : '' };
  }

  var api = { parse: parse, isStructured: isStructured, html: html, paint: paint, css: CSS, nextItem: nextItem };
  root.PlanView = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);

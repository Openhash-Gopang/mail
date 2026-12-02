/* 통계 — 나비웹은 오픈소스 프로젝트이고 모든 사용자가 운영 데이터를 공유한다.
   사용자 증가·전체 사용 시간·API 비용을 공개 운영 데이터에서 그린다.
   데이터: GET <PROXY>/public/stats → { series:[{date:'YYYY-MM-DD', users, hours, api_cost_usd, api_calls}], breakdown:[{name, cost_usd, calls}] }
   (연결 전에는 비어 있다고 알리고, 가상 데이터로 화면만 볼 수 있게 한다) */
(function () {
  'use strict';
  var data = null, demo = false;
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function fmt(n, d) { return Number(n).toLocaleString('ko-KR', { maximumFractionDigits: d || 0 }); }
  function demoData() {
    var s = [], u = 120, d0 = new Date(); d0.setDate(d0.getDate() - 89);
    for (var i = 0; i < 90; i++) { var d = new Date(d0); d.setDate(d.getDate() + i); u += Math.round(4 + i * 0.12 + Math.sin(i / 5) * 2);
      s.push({ date: d.toISOString().slice(0, 10), users: u, hours: Math.round(u * (0.7 + 0.1 * Math.sin(i / 7))), api_cost_usd: +(u * 0.045 + Math.sin(i / 3)).toFixed(2), api_calls: u * 14 }); }
    return { series: s, breakdown: [{ name: '나만의 AI 비서(나비)', cost_usd: 1420.5, calls: 210400 }, { name: '서류 작성', cost_usd: 860.2, calls: 98100 }, { name: '일머리 SP', cost_usd: 310.8, calls: 41200 }, { name: '그 밖', cost_usd: 142.4, calls: 20500 }] };
  }
  function line(series, key, unit, color) {
    var W = 560, H = 190, L = 44, R = 12, T = 12, B = 26, n = series.length; if (n < 2) return '<div class="nw-st-empty">데이터가 부족합니다.</div>';
    var vs = series.map(function (p) { return +p[key] || 0; }), max = Math.max.apply(null, vs) * 1.1 || 1, min = 0;
    var x = function (i) { return L + (W - L - R) * i / (n - 1); }, y = function (v) { return T + (H - T - B) * (1 - (v - min) / (max - min)); };
    var pts = vs.map(function (v, i) { return x(i).toFixed(1) + ',' + y(v).toFixed(1); }).join(' ');
    var grid = [0, .5, 1].map(function (f) { var v = max * f; return '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(v).toFixed(1) + '" y2="' + y(v).toFixed(1) + '" stroke="#E3E3E3"/><text x="' + (L - 6) + '" y="' + (y(v) + 4).toFixed(1) + '" text-anchor="end" font-size="11" fill="#444746">' + fmt(v, key === 'api_cost_usd' ? 0 : 0) + '</text>'; }).join('');
    var xs = [0, Math.floor(n / 2), n - 1].map(function (i) { return '<text x="' + x(i).toFixed(1) + '" y="' + (H - 8) + '" text-anchor="' + (i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle') + '" font-size="11" fill="#444746">' + series[i].date.slice(5) + '</text>'; }).join('');
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + unit + ' 추이">' + grid + xs + '<polygon points="' + L + ',' + y(0) + ' ' + pts + ' ' + (W - R) + ',' + y(0) + '" fill="' + color + '" opacity=".12"/><polyline points="' + pts + '" fill="none" stroke="' + color + '" stroke-width="2.5" stroke-linejoin="round"/></svg>';
  }
  function render() {
    var el = document.getElementById('stats-root'); if (!el) return;
    if (!data) {
      el.innerHTML = '<div class="nw-st-note"><b>공개 운영 데이터가 아직 연결되지 않았습니다.</b><p>나비웹은 오픈소스 프로젝트이며, 사용자 증가·전체 사용 시간·API 비용 같은 운영 데이터를 모든 사용자가 함께 봅니다. 데이터가 연결되면 이 화면에 그래프가 나타납니다.</p><button type="button" class="nw-st-btn" id="st-demo">가상 데이터로 화면 보기</button></div>';
      var b = document.getElementById('st-demo'); if (b) b.onclick = function () { demo = true; data = demoData(); render(); }; return;
    }
    var s = data.series, last = s[s.length - 1] || {}, first = s[0] || {}, mo = s.slice(-30);
    var sum = function (a, k) { return a.reduce(function (t, p) { return t + (+p[k] || 0); }, 0); };
    var bd = (data.breakdown || []), tot = bd.reduce(function (t, r) { return t + (+r.cost_usd || 0); }, 0) || 1;
    var tile = function (l, v, sub) { return '<div class="nw-st-tile"><span>' + l + '</span><b>' + v + '</b><i>' + sub + '</i></div>'; };
    var card = function (t, svg) { return '<section class="nw-st-card"><h3>' + t + '</h3>' + svg + '</section>'; };
    el.innerHTML = (demo ? '<div class="nw-st-demo">가상 데이터입니다. 실제 운영 데이터가 아닙니다.</div>' : '') +
      '<div class="nw-st-tiles">' + tile('사용자', fmt(last.users) + '명', '90일 전보다 +' + fmt((last.users || 0) - (first.users || 0)) + '명') +
      tile('최근 30일 사용 시간', fmt(sum(mo, 'hours')) + '시간', '하루 평균 ' + fmt(sum(mo, 'hours') / (mo.length || 1)) + '시간') +
      tile('최근 30일 API 비용', '$' + fmt(sum(mo, 'api_cost_usd')), 'API 호출 ' + fmt(sum(mo, 'api_calls')) + '회') + '</div>' +
      card('사용자 증가', line(s, 'users', '사용자 수', '#0B57D0')) + card('전체 사용 시간(시간/일)', line(s, 'hours', '사용 시간', '#188038')) + card('API 비용(USD/일)', line(s, 'api_cost_usd', 'API 비용', '#B3261E')) +
      (bd.length ? '<section class="nw-st-card"><h3>API 비용 내역(기능별)</h3><table class="nw-st-tb"><thead><tr><th>기능</th><th>호출</th><th>비용</th><th>비중</th></tr></thead><tbody>' + bd.map(function (r) { return '<tr><td>' + esc(r.name) + '</td><td>' + fmt(r.calls) + '</td><td>$' + fmt(r.cost_usd, 2) + '</td><td>' + fmt(100 * r.cost_usd / tot, 1) + '%</td></tr>'; }).join('') + '</tbody></table></section>' : '') +
      '<section class="nw-st-card nw-st-open"><h3>공개 운영 데이터</h3><p>나비웹은 오픈소스 프로젝트입니다. 이 숫자는 모든 사용자가 같은 것을 봅니다. 개인을 알아볼 수 있는 정보는 들어 있지 않고, 하루 단위로 합친 값만 공개합니다.</p><button type="button" class="nw-st-btn" id="st-dl">JSON으로 내려받기</button></section>';
    var dl = document.getElementById('st-dl'); if (dl) dl.onclick = function () { var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' })); a.download = 'naviweb-stats.json'; a.click(); };
  }
  function load() {
    var base = (typeof PROXY !== 'undefined') ? PROXY : ''; if (!base) { render(); return; }
    fetch(base + '/public/stats').then(function (r) { if (!r.ok) throw 0; return r.json(); }).then(function (j) { if (j && j.series && j.series.length) { data = j; demo = false; } render(); }).catch(function () { render(); });
  }
  function init() {
    var main = document.querySelector('main.content'); if (!main || document.getElementById('tab-stats')) return;
    var p = document.createElement('div'); p.id = 'tab-stats'; p.className = 'tab-panel'; p.innerHTML = '<div id="stats-root"></div>'; main.appendChild(p);
    var loaded = false;
    new MutationObserver(function () { if (p.classList.contains('active') && !loaded) { loaded = true; load(); } }).observe(p, { attributes: true, attributeFilter: ['class'] });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();

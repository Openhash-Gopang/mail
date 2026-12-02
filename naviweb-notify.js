/* 알림 버튼 — 위쪽 줄(user-row)에 종 모양 버튼과 알림 목록. 읽지 않은 알림이 있으면 "읽지 않은 알림 N" 알약으로 바뀐다.
   내용은 이미 계산하는 것을 모아 보여 준다: 일머리 마감·기한 알림(_guideAlerts)과 안 읽은 메일(_mailUnreadCount). */
(function () {
  'use strict';
  var RK = 'nw_notif_read_v1';
  function rd() { try { return JSON.parse(localStorage.getItem(RK) || '{}') || {}; } catch (e) { return {}; } }
  function wr(m) { try { var k = Object.keys(m); if (k.length > 300) k.slice(0, k.length - 300).forEach(function (x) { delete m[x]; }); localStorage.setItem(RK, JSON.stringify(m)); } catch (e) {} }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function stampOf(ms, d) { var x = new Date(ms || d.getTime()); return (x.getMonth() + 1) + '/' + x.getDate(); }
  function collect() {
    var out = [], d = new Date(), today = (d.getMonth() + 1) + '/' + d.getDate();
    try { var n = typeof _mailUnreadCount === 'function' ? _mailUnreadCount() : 0;
      if (n > 0) out.push({ key: 'mail|' + n, go: 'mail', who: '받은메일함', msg: '안 읽은 메일이 ' + n + '통 있습니다.', date: today, sev: 2 }); } catch (e) {}
    try { if (window.TaskMailRoute) window.TaskMailRoute.notices().slice(0, 20).forEach(function (a) { out.push({ key: a.key, go: a.go, who: '일머리 SP · 메일', msg: a.msg, date: stampOf(a.at, d), sev: 2 }); }); } catch (e) {}
    try { if (typeof _guideAlerts === 'function') _guideAlerts().forEach(function (a) { out.push({ key: a.key, go: a.go, who: '일머리', msg: a.msg, date: today, sev: a.sev }); }); } catch (e) {}
    return out;
  }
  var ICON = '<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true"><path d="M12 22a2 2 0 0 0 2-2h-4a2 2 0 0 0 2 2zm6-6V11c0-3.07-1.64-5.64-4.5-6.32V4a1.5 1.5 0 0 0-3 0v.68C7.63 5.36 6 7.92 6 11v5l-2 2v1h16v-1l-2-2zm-2 1H8v-6c0-2.48 1.51-4.5 4-4.5s4 2.02 4 4.5v6z"/></svg>';
  function init() {
    var row = document.getElementById('user-row'); if (!row || document.getElementById('nw-notif')) return;
    var host = document.createElement('div'); host.id = 'nw-notif';
    host.innerHTML = '<button type="button" class="nw-n-pill" hidden></button>' +
      '<button type="button" class="nw-n-btn" aria-label="알림" aria-haspopup="true" aria-expanded="false">' + ICON + '<span class="nw-n-dot" hidden></span></button>' +
      '<div class="nw-n-pop" role="dialog" aria-label="알림" hidden></div>';
    var slot = row.querySelector('.hondi-user-slot'); row.insertBefore(host, slot || null);
    var pill = host.querySelector('.nw-n-pill'), btn = host.querySelector('.nw-n-btn'), dot = host.querySelector('.nw-n-dot'), pop = host.querySelector('.nw-n-pop');
    var list = [];
    function unread() { var r = rd(); return list.filter(function (a) { return !r[a.key]; }); }
    function paintBar() {
      list = collect(); var u = unread().length;
      pill.hidden = !u; dot.hidden = true;
      if (u) pill.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path d="M12 22a2 2 0 0 0 2-2h-4a2 2 0 0 0 2 2zm6-6V11c0-3.07-1.64-5.64-4.5-6.32V4a1.5 1.5 0 0 0-3 0v.68C7.63 5.36 6 7.92 6 11v5l-2 2v1h16v-1l-2-2z"/></svg>읽지 않은 알림 ' + (u > 99 ? '99+' : u);
    }
    function paintPop() {
      var r = rd();
      pop.innerHTML = '<div class="nw-n-head"><b>알림</b><button type="button" class="nw-n-all">모두 읽음</button></div>' +
        (list.length ? list.map(function (a, i) {
          return '<button type="button" class="nw-n-item' + (r[a.key] ? '' : ' nw-unread') + '" data-i="' + i + '"><span class="nw-n-av">' + ICON + '</span>' +
            '<span class="nw-n-tx"><span class="nw-n-who">' + esc(a.who) + '<i>' + esc(a.date) + '</i></span><span class="nw-n-msg">' + esc(a.msg) + '</span></span></button>';
        }).join('') : '<div class="nw-n-empty">새 알림이 없습니다.</div>');
    }
    function open(v) { pop.hidden = !v; btn.setAttribute('aria-expanded', v ? 'true' : 'false'); if (v) { paintBar(); paintPop(); } }
    btn.onclick = pill.onclick = function (e) { e.stopPropagation(); open(pop.hidden); };
    pop.onclick = function (e) {
      e.stopPropagation();
      if (e.target.closest('.nw-n-all')) { var m = rd(); list.forEach(function (a) { m[a.key] = 1; }); wr(m); paintBar(); paintPop(); return; }
      var it = e.target.closest('.nw-n-item'); if (!it) return; var a = list[+it.dataset.i]; if (!a) return;
      var m2 = rd(); m2[a.key] = 1; wr(m2); open(false); paintBar();
      try { if (typeof _notifyGo === 'function') _notifyGo(a.go); } catch (x) {}
    };
    document.addEventListener('click', function () { if (!pop.hidden) open(false); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !pop.hidden) { open(false); btn.focus(); } });
    window.NaviwebNotify = { refresh: function () { paintBar(); if (!pop.hidden) paintPop(); } };
    paintBar(); setInterval(paintBar, 20000); setTimeout(paintBar, 3000);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();

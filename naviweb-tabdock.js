/* 탭 줄 도킹 (2026-12-09) — 페이지 위쪽 탭 줄은 처음엔 제목 바로 아래에 Material 버튼으로 나란히 놓이고,
   스크롤하면 부드러운 애니메이션과 함께 맨 위 줄의 제목 오른쪽으로 올라간다. 위로 돌아가면 제자리로 내려온다.
   활성 탭은 채워진 톤(tonal)으로, 나머지는 윤곽/글자 버튼으로 구분한다. */
(function () {
  'use strict';
  var BARS = [['#tab-aigov', '#aigov-tabs'], ['#tab-whitepaper', '.wp-tabs'], ['#tab-xokorea', '.wp-tabs'], ['#tab-expert100k', '.wp-tabs'],
              ['#tab-intro', '.intro-tabs'], ['#tab-settings', '.set-tabs']];
  var PINNED = '#tab-aigov';   // AI 정부: 제목 없이 탭 두 개만 맨 위 줄에 늘 고정한다(2026-12-09)
  var DOCK_AT = 60, UNDOCK_AT = 6, docked = null, busy = 0, lockUntil = 0;
  /* 스크롤 앵커링이 탭 줄을 옮길 때 스크롤 위치를 흔들어 올렸다 내렸다를 되풀이(멈춤)하지 않게 한다 */
  document.documentElement.style.overflowAnchor = 'none';
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  function row() { return document.getElementById('user-row'); }
  function activeBar() {
    /* 이미 맨 위 줄로 올라간 탭 줄은 패널 안에 없으므로, 제자리 표시(placeholder)가 속한 패널이 열려 있으면 그 줄을 그대로 돌려준다 */
    if (docked && docked._nwPh && docked._nwPh.parentNode) { var hp = docked._nwPh.parentNode.closest('.tab-panel'); if (hp && hp.classList.contains('active')) return docked; }
    for (var i = 0; i < BARS.length; i++) {
      var p = document.querySelector(BARS[i][0] + '.active'); if (!p) continue;
      var b = p.querySelector(BARS[i][1]); if (b) return b;
    }
    return null;
  }
  function fly(bar, from) {   // 옮기기 전 위치(from)에서 지금 위치로 미끄러진다
    if (reduce || !bar.animate) return;
    var to = bar.getBoundingClientRect(), dx = from.left - to.left, dy = from.top - to.top;
    bar.animate([{ transform: 'translate(' + dx + 'px,' + dy + 'px)', opacity: .35 }, { transform: 'none', opacity: 1 }],
      { duration: 280, easing: 'cubic-bezier(.2,0,0,1)' });
  }
  function dock(bar, pinned) {
    var r = row(); if (!r || docked === bar) return;
    var from = bar.getBoundingClientRect(), ph = document.createElement('div');
    ph.className = 'nw-tabs-ph'; ph.style.height = pinned ? '0' : bar.offsetHeight + 'px'; ph.style.margin = getComputedStyle(bar).margin;
    bar.parentNode.insertBefore(ph, bar); bar._nwPh = ph;
    var t = document.getElementById('nw-pt');
    r.insertBefore(bar, pinned ? r.firstChild : (t && t.parentNode === r && !t.hidden ? t.nextSibling : r.firstChild));
    bar.classList.add('nw-tabs-docked'); document.body.classList.add('nw-tabs-on'); docked = bar;
    if (pinned) { bar.classList.add('nw-tabs-pinned'); document.body.classList.add('nw-pinned'); } else fly(bar, from);
  }
  function undock(bar, animate) {
    var ph = bar && bar._nwPh; if (!ph || !ph.parentNode) { docked = null; return; }
    var from = bar.getBoundingClientRect();
    ph.parentNode.insertBefore(bar, ph); ph.parentNode.removeChild(ph); bar._nwPh = null;
    bar.classList.remove('nw-tabs-docked', 'nw-tabs-pinned'); document.body.classList.remove('nw-tabs-on', 'nw-pinned'); docked = null;
    if (animate) fly(bar, from);
  }
  function sync() {
    if (busy) return;
    if (Date.now() < lockUntil) { clearTimeout(sync._t); sync._t = setTimeout(sync, lockUntil - Date.now() + 20); return; }
    busy = 1;
    try {
      var bar = activeBar(), y = window.pageYOffset || document.documentElement.scrollTop || 0, moved = false;
      if (docked && docked !== bar) undock(docked, false);
      var home = bar && (bar._nwPh && bar._nwPh.parentNode || bar.parentNode), pin = !!(home && home.closest && home.closest(PINNED));
      if (bar && pin) { if (!docked) dock(bar, true); }
      else if (bar) {
        if (!docked && y > DOCK_AT) { dock(bar); moved = true; }
        else if (docked === bar && y < UNDOCK_AT) { undock(bar, true); moved = true; }
      }
      if (moved) { lockUntil = Date.now() + 450; if (Math.abs((window.pageYOffset || 0) - y) > 1) window.scrollTo(0, y); }
    } finally { busy = 0; }
  }
  function init() {
    window.addEventListener('scroll', sync, { passive: true });
    document.addEventListener('click', function () { setTimeout(sync, 0); }, true);
    new MutationObserver(sync).observe(document.querySelector('main.content') || document.body, { subtree: true, attributes: true, attributeFilter: ['class'] });
    sync();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();

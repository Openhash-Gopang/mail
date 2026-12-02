/* 페이지마다 제목을 달고, 스크롤하면 작아지는 효과를 준다. 제목은 왼쪽 메뉴의 현재 항목 이름을 쓴다. */
(function () {
  'use strict';
  var NO_TITLE = { home: 1, doc: 1, letter: 1, verdict: 1, campaign: 1, compose: 1 };
  function init() {
    var main = document.querySelector('main.content'); if (!main || document.getElementById('nw-pt')) return;
    var bar = document.createElement('div'); bar.id = 'nw-pt'; bar.hidden = true;
    var h = document.createElement('h1'); h.className = 'nw-pt-t'; bar.appendChild(h);
    var row = main.querySelector('.user-row'); main.insertBefore(bar, row ? row.nextSibling : main.firstChild);
    function sync() {
      var b = document.querySelector('.side-nav .nav-btn.active'); var id = b ? b.id.replace('tab-btn-', '') : 'home';
      var label = b ? (b.getAttribute('data-label') || '').trim() : '';
      if (NO_TITLE[id] || !label) { bar.hidden = true; return; }
      h.textContent = label; bar.hidden = false; onScroll();
    }
    var small = false;
    function onScroll() {
      var y = window.pageYOffset || document.documentElement.scrollTop || 0;
      var next = small ? y > 4 : y > 48;
      if (next !== small) { small = next; bar.classList.toggle('nw-small', small); }
    }
    window.addEventListener('scroll', onScroll, { passive: true });
    new MutationObserver(sync).observe(document.querySelector('.side-nav'), { subtree: true, attributes: true, attributeFilter: ['class'] });
    sync();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();

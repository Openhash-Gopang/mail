/* 페이지마다 제목을 달고, 스크롤하면 작아지는 효과를 준다. 제목은 왼쪽 메뉴의 현재 항목 이름을 쓴다. */
(function () {
  'use strict';
  var NO_TITLE = { home: 1, doc: 1, letter: 1, verdict: 1, campaign: 1, compose: 1 };
  function init() {
    var main = document.querySelector('main.content'); if (!main || document.getElementById('nw-pt')) return;
    var bar = document.createElement('div'); bar.id = 'nw-pt'; bar.hidden = true;
    // 2026-12-12: 국가 인프라 항목(은행·증권 …)의 화면에서는 제목 왼쪽에 '국가 인프라로 돌아가기' 화살표를 둔다.
    var back = document.createElement('button'); back.type = 'button'; back.className = 'nw-pt-back'; back.hidden = true; back.setAttribute('aria-label', '국가 인프라로 돌아가기'); back.title = '국가 인프라로 돌아가기';
    back.innerHTML = '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path fill="currentColor" d="M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z"/></svg>';
    back.addEventListener('click', function () { if (window._nationInfraOpen) window._nationInfraOpen(); });
    bar.appendChild(back);
    var h = document.createElement('h1'); h.className = 'nw-pt-t'; bar.appendChild(h);
    /* 일머리 화면: 제목 오른쪽의 "예시" 단추 — 일의 예시(식당 창업, 민사 소송 등)를 고르고 계획서가 처리되는 모습을 본다(2026-12-09) */
    var ex = document.createElement('button'); ex.type = 'button'; ex.className = 'nw-pt-ex'; ex.id = 'nw-pt-ex'; ex.hidden = true; ex.textContent = '예시';
    ex.title = '일머리가 계획서를 쓰고 하나씩 처리하는 모습을 예로 봅니다';
    ex.addEventListener('click', function () { if (window.Hub && Hub.openExample) Hub.openExample(); });
    bar.appendChild(ex);
    var row = main.querySelector('.user-row');
    /* 2026-12-09: 제목은 맨 위 줄(user-row) 왼쪽에 둔다 — 별도 제목 줄이 없어져 본문이 넓어진다 */
    if (row) row.insertBefore(bar, row.firstChild); else main.insertBefore(bar, main.firstChild);
    function sync() {
      var b = document.querySelector('.side-nav .nav-btn.active'); var id = b ? b.id.replace('tab-btn-', '') : 'home';
      var label = b ? (b.getAttribute('data-label') || '').trim() : '';
      if (NO_TITLE[id] || !label) { bar.hidden = true; return; }
      h.textContent = label; back.hidden = !(window.NW_INFRA_IDS && window.NW_INFRA_IDS[id]); ex.hidden = id !== 'guidenav'; bar.hidden = false; onScroll();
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

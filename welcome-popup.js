/* welcome-popup.js — 첫 방문 안내 팝업 "처음 오셨나요? '나비에게 지시하세요'를 읽어보세요." (2026-12-12, 주피터 지시)
   · 나비웹 첫 화면(대화 입력 화면)이 보일 때 아래쪽 가운데에 Material 스낵바 카드로 뜬다.
   · [닫기] 이번 방문 동안만 닫는다(탭을 닫았다 다시 열면 다시 뜬다). [다시 보지 않기] 이 브라우저에서 다시 띄우지 않는다.
   · 굵은 '나비에게 지시하세요'를 누르면 안내 페이지(manual/naviweb-guide.html)로 간다 — naviweb-rail.js 의 window._naviGuideOpen. 정의돼 있지 않으면 '간단한 소개'를 연다.
   · 저장소(localStorage·sessionStorage)를 못 쓰는 환경에서는 저장 없이 이번 화면에서만 동작한다. */
(function () {
  'use strict';
  var NEVER = 'navi_guide_popup_never', SESSION = 'navi_guide_popup_closed', box = null, mo = null;
  function get(st, k) { try { return window[st].getItem(k) === '1'; } catch (e) { return false; } }
  function set(st, k) { try { window[st].setItem(k, '1'); } catch (e) { /* 저장 못 하면 이번 화면에서만 */ } }
  function homeVisible() { var t = document.getElementById('tab-compose'); return !!t && t.classList.contains('active'); }
  function openGuide() {
    if (typeof window._naviGuideOpen === 'function') { window._naviGuideOpen(); return; }
    if (typeof window._switchTab === 'function') window._switchTab('usage');   // 임시: 나비 안내 페이지가 생기기 전까지 '간단한 소개'
  }
  var X = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><path fill="currentColor" d="M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg>';
  function css() {
    if (document.getElementById('nwp-css')) return;
    var s = document.createElement('style'); s.id = 'nwp-css';
    s.textContent = '#nwp{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:1000;display:flex;align-items:center;flex-wrap:wrap;gap:4px 12px;max-width:calc(100% - 32px);padding:12px 8px 12px 20px;border-radius:16px;background:#fff;border:1px solid #c4c7c5;box-shadow:0 4px 14px rgba(0,0,0,.18);font:400 15px/24px Pretendard,Roboto,"Noto Sans KR",system-ui,sans-serif;color:#1f1f1f}' +
      '#nwp[hidden]{display:none}#nwp .nwp-t{margin-right:4px}#nwp .nwp-t button{all:unset;cursor:pointer;font-weight:700;color:#0b57d0;text-decoration:underline;text-underline-offset:3px}#nwp .nwp-t button:focus-visible{outline:2px solid #0b57d0;outline-offset:2px;border-radius:4px}' +
      '#nwp .nwp-a{display:flex;gap:4px;margin-left:auto}#nwp .nwp-b{display:inline-flex;align-items:center;gap:6px;height:40px;padding:0 12px;border:0;border-radius:20px;background:transparent;color:#0b57d0;font:500 14px/20px inherit;font-family:inherit;cursor:pointer}' +
      '#nwp .nwp-b:hover{background:rgba(11,87,208,.08)}#nwp .nwp-b:focus-visible{outline:2px solid #0b57d0;outline-offset:2px}' +
      '@media (max-width:520px){#nwp{bottom:16px}#nwp .nwp-a{margin-left:0;width:100%;justify-content:flex-end}}' +
      '@media (prefers-reduced-motion:no-preference){#nwp{animation:nwp-in .25s ease-out}@keyframes nwp-in{from{opacity:0;transform:translate(-50%,12px)}to{opacity:1;transform:translate(-50%,0)}}}';
    document.head.appendChild(s);
  }
  function build() {
    if (box) return box; css();
    box = document.createElement('div'); box.id = 'nwp'; box.setAttribute('role', 'region'); box.setAttribute('aria-label', '처음 방문 안내'); box.hidden = true;
    box.innerHTML = '<span class="nwp-t">처음 오셨나요? <button type="button" id="nwp-go">나비에게 지시하세요</button>를 읽어보세요.</span>' +
      '<span class="nwp-a"><button type="button" class="nwp-b" id="nwp-close">' + X + '닫기</button><button type="button" class="nwp-b" id="nwp-never">' + X + '다시 보지 않기</button></span>';
    document.body.appendChild(box);
    box.querySelector('#nwp-go').onclick = function () { openGuide(); };
    box.querySelector('#nwp-close').onclick = function () { set('sessionStorage', SESSION); hide(); };
    box.querySelector('#nwp-never').onclick = function () { set('localStorage', NEVER); hide(); };
    box.addEventListener('keydown', function (e) { if (e.key === 'Escape') { set('sessionStorage', SESSION); hide(); } });
    return box;
  }
  function hide() { if (box) box.hidden = true; if (mo) { mo.disconnect(); mo = null; } }
  function sync() { if (!box) return; box.hidden = !homeVisible(); }
  function start() {
    if (get('localStorage', NEVER) || get('sessionStorage', SESSION)) return;
    build(); sync();
    var tab = document.getElementById('tab-compose');
    if (tab && window.MutationObserver) { mo = new MutationObserver(sync); mo.observe(tab, { attributes: true, attributeFilter: ['class'] }); }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(start, 600); }); else setTimeout(start, 600);
  window.NaviWelcomePopup = { _keys: { NEVER: NEVER, SESSION: SESSION } };
})();

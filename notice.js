/**
 * notice.js — 안내 문구 배너와 '다시 보지 않기' (2026-11-29)
 * data-notice="고유키" 가 붙은 요소를 배너로 만들고 '다시 보지 않기 ×' 버튼을 단다. 화면이 다시 그려져도 다시 붙인다.
 * 숨김은 이 브라우저에만 저장하며, [data-notice-restore] 버튼으로 모두 되돌린다. 오류·상태 문구에는 data-notice 를 달지 않는다.
 * data-hint="고유키" 요소(첫 화면의 ? 등)는 hide(키)로 숨기며, 같은 복원 버튼으로 되돌린다.
 */
(function (root) {
  'use strict';
  var KEY = 'navi_notices_hidden_v1';
  var LABEL = '다시 보지 않기 ×';
  var doc = root.document, mem = null;
  function load() { try { var o = JSON.parse(root.localStorage.getItem(KEY) || '{}'); return o && typeof o === 'object' ? o : {}; } catch (e) { return {}; } }
  function hidden() { return mem || (mem = load()); }
  function store() { try { root.localStorage.setItem(KEY, JSON.stringify(mem)); return true; } catch (e) { return false; } }   // 저장 못 해도 이번 화면에서는 숨긴다
  function button(el) { for (var i = 0; i < el.children.length; i++) if (el.children[i].classList.contains('nv-x')) return el.children[i]; return null; }
  function apply() {
    var h = hidden(), list = doc.querySelectorAll('[data-notice]');
    for (var i = 0; i < list.length; i++) {
      var el = list[i], off = !!h[el.getAttribute('data-notice')];
      if (el.classList.contains('nv-off') !== off) el.classList.toggle('nv-off', off);
      if (!el.classList.contains('nv-notice')) el.classList.add('nv-notice');
      if (!button(el)) {
        var b = doc.createElement('button'); b.type = 'button'; b.className = 'nv-x'; b.textContent = LABEL;
        el.insertBefore(b, el.firstChild);
      }
    }
    var hints = doc.querySelectorAll('[data-hint]');   // 한 번 열어 보면 사라지는 도움 단추 — × 버튼은 달지 않는다
    for (var k = 0; k < hints.length; k++) {
      var gone = !!h[hints[k].getAttribute('data-hint')];
      if (hints[k].classList.contains('nv-off') !== gone) hints[k].classList.toggle('nv-off', gone);
    }
    var any = Object.keys(h).length > 0, rs = doc.querySelectorAll('[data-notice-restore]');
    for (var j = 0; j < rs.length; j++) if (rs[j].hidden !== !any) rs[j].hidden = !any;
  }
  function hide(key) { if (!key) return; hidden()[key] = 1; store(); apply(); }
  function restore() { mem = {}; store(); apply(); }
  doc.addEventListener('click', function (e) {
    var t = e.target && e.target.closest ? e.target.closest('.nv-x, [data-notice-restore]') : null; if (!t) return;
    var box = t.classList.contains('nv-x') ? t.parentElement : null;
    if (box && box.hasAttribute('data-notice')) { e.preventDefault(); e.stopPropagation(); hide(box.getAttribute('data-notice')); }
    else if (t.hasAttribute('data-notice-restore')) { e.preventDefault(); restore(); }
  }, true);
  root.addEventListener('storage', function (e) { if (e.key === KEY) { mem = null; apply(); } });
  function start() {
    apply();
    if (root.MutationObserver) new root.MutationObserver(apply).observe(doc.body, { childList: true, subtree: true });
  }
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', start); else start();
  root.NaviNotice = { apply: apply, hide: hide, restore: restore, isHidden: function (k) { return !!hidden()[k]; }, LABEL: LABEL, _KEY: KEY };
})(typeof window !== 'undefined' ? window : globalThis);

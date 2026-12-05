/**
 * notice.js — 안내 문구 배너와 '다시 보지 않기' (2026-11-29)
 * data-notice="고유키" 가 붙은 요소를 배너로 만들고 '다시 보지 않기 ×' 버튼을 단다. 화면이 다시 그려져도 다시 붙인다.
 * 숨김은 이 브라우저에만 저장하며, [data-notice-restore] 버튼으로 모두 되돌린다. 오류·상태 문구에는 data-notice 를 달지 않는다.
 * [data-help-scope] 안의 안내 문구(2026-12-05)는 배너 대신 "?" 아이콘이 되고, 누르면 팝업으로 보여 준다(카드 안이면 카드 제목 옆, 아니면 그 자리).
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
  // ── "?" 도움말 팝업 ──
  var CSS = '.nv-help-src{display:none!important}' +
    '.nv-q{position:relative;display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;margin:0 0 0 8px;padding:0;border:0;border-radius:50%;background:var(--pri-bg,#e8f0fe);color:var(--pri,#1a56db);font:inherit;font-size:15px;font-weight:700;line-height:1;cursor:pointer;vertical-align:middle;transition:box-shadow .15s,background .15s,color .15s}' +
    '.nv-q::after{content:"";position:absolute;inset:-6px}' +
    '.nv-q:hover{box-shadow:inset 0 0 0 40px rgba(0,0,0,.07)}' +
    '.nv-q:focus-visible{outline:none;box-shadow:0 0 0 2px var(--pri,#1a56db)}' +
    '.nv-q.on{background:var(--pri,#1a56db);color:#fff}' +
    '.nv-pop-scrim{position:fixed;inset:0;z-index:9500;background:rgba(0,0,0,.4);display:flex;align-items:center;justify-content:center;padding:16px}' +
    '.nv-pop{width:min(520px,100%);max-height:80vh;overflow:auto;box-sizing:border-box;background:#fff;color:var(--txt,#1c1b1f);border-radius:20px;padding:20px 22px 12px;box-shadow:0 8px 32px rgba(0,0,0,.3);font-size:14px;line-height:1.75}' +
    '.nv-pop p,.nv-pop div{margin:0}.nv-pop .nv-pop-item+.nv-pop-item{margin-top:12px;padding-top:12px;border-top:1px solid var(--bdr,#e3e5e8)}' +
    '.nv-pop-act{display:flex;justify-content:flex-end;margin-top:10px}' +
    '.nv-pop-act button{border:0;border-radius:20px;padding:8px 18px;font:inherit;font-size:14px;font-weight:600;background:transparent;color:var(--pri,#1a56db);cursor:pointer}.nv-pop-act button:hover{background:var(--pri-bg,#e8f0fe)}';
  function injectCss() { if (doc.getElementById('nv-help-css')) return; var st = doc.createElement('style'); st.id = 'nv-help-css'; st.textContent = CSS; (doc.head || doc.documentElement).appendChild(st); }
  function helpHost(el) {
    if (el.matches && el.matches('[data-notice="profile-head"],[data-notice="profile-keys"]')) { var sec = el.closest('.set-sec'), t = sec && sec.querySelector('.m3-head h3'); if (t) return t; }   // 프로필 탭 위쪽 안내 둘은 제목 옆 아이콘 하나로
    var c = el.closest('.md-card'), h = c && c.querySelector('h4'); if (h) return h;
    c = el.closest('.pf-fields'); h = c && c.querySelector('.pf-fields-head b'); return h || null;
  }
  function openHelp(btn) {
    var srcs = (btn.__srcs || []).filter(function (x) { return doc.documentElement.contains(x); });
    if (!srcs.length) return;
    var scrim = doc.createElement('div'); scrim.className = 'nv-pop-scrim';
    var pop = doc.createElement('div'); pop.className = 'nv-pop'; pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-modal', 'true'); pop.setAttribute('aria-label', '설명');
    srcs.forEach(function (x) { var item = doc.createElement('div'); item.className = 'nv-pop-item'; item.innerHTML = x.innerHTML; var xs = item.querySelectorAll('.nv-x'); for (var i = 0; i < xs.length; i++) xs[i].remove(); pop.appendChild(item); });
    var act = doc.createElement('div'); act.className = 'nv-pop-act'; var ok = doc.createElement('button'); ok.type = 'button'; ok.textContent = '닫기'; act.appendChild(ok); pop.appendChild(act);
    scrim.appendChild(pop); doc.body.appendChild(scrim); btn.classList.add('on');
    function close() { doc.removeEventListener('keydown', key, true); scrim.remove(); btn.classList.remove('on'); try { btn.focus(); } catch (e) {} }
    function key(e) { if (e.key === 'Escape') { e.preventDefault(); close(); } }
    doc.addEventListener('keydown', key, true); ok.addEventListener('click', close); scrim.addEventListener('mousedown', function (e) { if (e.target === scrim) close(); }); ok.focus();
  }
  function helpify(el) {
    if (el.__nvHelp) return; el.__nvHelp = 1; el.classList.add('nv-help-src'); injectCss();
    var host = helpHost(el), btn = host && host.querySelector(':scope > .nv-q');
    if (btn) { btn.__srcs.push(el); return; }
    btn = doc.createElement('button'); btn.type = 'button'; btn.className = 'nv-q'; btn.textContent = '?'; btn.setAttribute('aria-label', '설명 보기'); btn.title = '설명 보기'; btn.__srcs = [el];
    btn.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); openHelp(btn); });
    if (host) host.appendChild(btn); else if (el.parentNode) el.parentNode.insertBefore(btn, el);
  }
  function apply() {
    var h = hidden(), list = doc.querySelectorAll('[data-notice]');
    for (var i = 0; i < list.length; i++) {
      var el = list[i];
      if (el.closest && el.closest('[data-help-scope]')) { helpify(el); continue; }   // 설정 화면 등: 배너 대신 ? 아이콘
      var off = !!h[el.getAttribute('data-notice')];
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
    injectCss(); apply();
    if (root.MutationObserver) new root.MutationObserver(apply).observe(doc.body, { childList: true, subtree: true });
  }
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', start); else start();
  root.NaviNotice = { open: openHelp, apply: apply, hide: hide, restore: restore, isHidden: function (k) { return !!hidden()[k]; }, LABEL: LABEL, _KEY: KEY };
})(typeof window !== 'undefined' ? window : globalThis);

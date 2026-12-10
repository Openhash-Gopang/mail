/* 나비웹 공통 안내 패널 동작(2026-12-11). 페이지는 먼저 window.NAVI_PANEL = { old: '옛 저장 키', key: '저장 키' } 를 정한 뒤 이 파일을 불러온다.
   닫은 안내는 이 사용자(브라우저)의 다음 방문부터 접힌 채로 표시하고, 머리줄을 누르면 언제든 다시 펼쳐 볼 수 있다(그 방문에서만). */
var INFO_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 7h2v2h-2zm0 4h2v6h-2zm1-9C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8-3.59 8-8 8z"/></svg>';
var CHEV = '<svg viewBox="0 0 24 24"><path d="M7.41 8.59 12 13.17l4.59-4.58L18 10l-6 6-6-6z"/></svg>';
var NK_OLD = (window.NAVI_PANEL || {}).old || '', nkMem = null;
function nkUid() { try { var u = JSON.parse(localStorage.getItem('gopang_user_v4') || 'null') || {}; return String(u.id || u.uid || u.email || u.phone || '').replace(/[^\w@.\-]/g, '').slice(0, 60); } catch (e) { return ''; } }
var NK = ((window.NAVI_PANEL || {}).key || 'naviweb_closed_cards_v1') + ':' + (nkUid() || 'anon');
function nkLoad() { if (nkMem) return nkMem; var old = {}; try { old = JSON.parse(localStorage.getItem(NK_OLD) || '{}') || {}; } catch (e) { /* 옛 저장값 없음 */ } try { nkMem = Object.assign(old, JSON.parse(localStorage.getItem(NK) || '{}') || {}); } catch (e) { nkMem = old; } return nkMem; }
function nkClose(key) { nkLoad()[key] = 1; try { localStorage.setItem(NK, JSON.stringify(nkMem)); } catch (e) { /* 저장 못 해도 이번 화면에서는 닫는다 */ } }
function nvEsc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
var HP_TPL = '<section class="hp" data-nk="{key}"><button class="hp-h" type="button" aria-expanded="true"><span class="hp-i">' + INFO_SVG + '</span><span class="hp-t">{title}</span><span class="hp-c">' + CHEV + '</span></button><div class="hp-s slide open"><div><div class="hp-b">{body}<div class="hp-a"><button class="hp-x" type="button">닫기</button></div></div></div></div></section>';
function ncard(key, html, title) {
  var c = document.createElement('div'); c.innerHTML = HP_TPL.replace('{key}', key).replace('{title}', nvEsc(title || '안내')).replace('{body}', '<p>' + html + '</p>');
  return c.firstChild;
}
function hpSet(c, open) {
  var s2 = c.querySelector('.hp-s'), h = c.querySelector('.hp-h');
  s2.classList.toggle('open', open); c.classList.toggle('shut', !open); h.setAttribute('aria-expanded', String(open));
  s2.querySelector('.hp-b').inert = !open;   // 접힌 안내 안의 링크·단추는 Tab 으로 닿지 않게
}
function nkInit() {
  var l = document.querySelectorAll('.hp[data-nk]');
  for (var i = 0; i < l.length; i++) hpSet(l[i], !nkLoad()[l[i].getAttribute('data-nk')]);
  document.addEventListener('click', function (e) {
    var t = e.target && e.target.closest ? e.target : null; if (!t) return;
    var x = t.closest('.hp .hp-x'), h = t.closest('.hp .hp-h');
    if (x) { var c = x.closest('.hp'); nkClose(c.getAttribute('data-nk')); hpSet(c, false); var hh = c.querySelector('.hp-h'); if (hh) hh.focus(); }
    else if (h) { var c2 = h.closest('.hp'); hpSet(c2, c2.classList.contains('shut')); }
  });
}

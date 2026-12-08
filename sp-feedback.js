/* sp-feedback.js — 모든 SP 대화의 "이 AI 개선 제안" 단추 (2026-12-09, 주피터 지시)
 * SP 가 답할 때마다 말풍선 아래에 작은 단추를 단다(가장 마지막 답에만). 누르면 제보 창(feedback-kit.js 의 kind 'sp')이 열리고, 제안은 기존 제보 창구로 간다.
 * 제안은 주간 작업(scripts/sp-revise.mjs)이 모아 SP 작성 SP 에 전달해 반영안을 만든다 — 사용자 글은 "신뢰할 수 없는 자료"로만 쓰인다.
 * 전역: window.SPFeedback = { footer(hostEl, ref), refOf(o), clear }   ref = { id:'expert:SP_lawyer', name, rev }
 */
(function (root) {
  'use strict';
  /** 화면의 SP 설정(_org 나 InfraHost 설정)에서 목록 식별자를 만든다. 목록에 없는 임시 SP(local:)는 null. */
  function refOf(o, dir) {
    if (!o) return null; var sp = String(o.sp || ''), key = String(o.key || ''), id = null, name = o.label || '';
    if (/^local:/.test(sp)) return null;
    if (/^SP_/.test(sp)) id = 'expert:' + sp;
    else if (/^inline:draft:/.test(sp)) id = 'gov:' + sp.slice(13);
    else if (/^inline:SP-DRAFT-/.test(sp)) id = 'gov:' + sp.slice(7);
    else if (/^SP-|^prompts\//.test(sp)) id = 'gov:' + sp;
    else if (o.guide) id = 'infra:kguide';
    else if (o.infra) id = 'infra:' + key;
    if (!id) return null;
    var rev = ''; try { rev = dir && dir.version ? String(dir.version()) : ''; } catch (e) {}
    return { id: id, name: name, rev: rev };
  }
  function clear() { var a = document.querySelectorAll('.spfb-foot'); for (var i = 0; i < a.length; i++) a[i].remove(); }
  function footer(host, ref) {
    if (!host || !ref || !host.parentNode || !root.NaviFeedback) return;
    clear();
    var f = document.createElement('div'); f.className = 'spfb-foot';
    var b = document.createElement('button'); b.type = 'button'; b.textContent = '이 AI 개선 제안'; b.setAttribute('aria-label', (ref.name || '이 AI') + ' 개선 제안 보내기');
    b.onclick = function () { root.NaviFeedback.open({ kind: 'sp', sp: ref.id, rev: ref.rev, label: ref.name, ctx: { screen: 'sp-chat' } }); };
    f.appendChild(b); host.parentNode.insertBefore(f, host.nextSibling);
  }
  if (typeof document !== 'undefined') { var st = document.createElement('style'); st.textContent = '.spfb-foot{margin:2px 0 10px 4px}.spfb-foot button{border:0;background:none;color:#5f6368;font:inherit;font-size:12px;text-decoration:underline;cursor:pointer;padding:4px 2px;min-height:24px}.spfb-foot button:hover{color:#0b57d0}'; (document.head || document.documentElement).appendChild(st); }
  root.SPFeedback = { footer: footer, refOf: refOf, clear: clear };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.SPFeedback;
})(typeof window !== 'undefined' ? window : globalThis);

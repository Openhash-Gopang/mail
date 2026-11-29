/* ═════════════════════════════════════════════════
   task-account.js — 과제 자료의 계정 분리(2026-11-30)
   - 과제·Event·소속 기록·업무(Case)·작성 중 서류·편지는 로그인한 계정의 자리에만 저장하고, 그 계정에게만 보여 준다.
   - 이 화면의 계정(bound)은 화면을 열 때 한 번 정한다. 쓰는 것은 언제나 bound 자리에 쓴다.
     로그인 계정이 바뀌면(로그아웃 포함) 화면을 새로 연다. 로그인하지 않은 화면의 기록은 남기지 않는다.
   - 계정 분리 전의 자료는 만든 계정을 알 수 없어 한 번 삭제한다(테스트 단계, 사용자 지시). 작성한 서류·양식·첨부서류·이력·설정은 남긴다.
   - 같은 브라우저 프로필의 저장소를 직접 열어 보는 사람까지 막는 장치는 아니다.
   - KAuth 다음, 과제 모듈들보다 먼저 불러야 한다.
   ═════════════════════════════════════════════════ */
(function (root) {
  'use strict';
  var LEGACY = ['navi_guide_plans_v1', 'navi_task_events_v1', 'navi_task_links_v1', 'navi_task_links_pending_v1', 'navi_task_cards_v1', 'navi_guide_tombs_v1',
    'navi_guide_pdvsig_v1', 'navi_guide_notified_v1', 'navi_reply_dismissed_v1',
    'navi_task_sync_pref_v1', 'navi_task_sync_device_v1', 'navi_task_sync_owner_v1', 'navi_task_sync_replaced_v1', 'navi_task_sync_state_v1'];
  var LEGACY_CASE_DB = 'hondi_case_store', DONE = 'navi_task_legacy_purged_v1', PDV_DONE = 'navi_task_legacy_pdv_purged_v1', TABKEY = 'navi_task_tab_owner';
  var OWNED = /^(guide-)?u[0-9a-f]{16}-/;

  function fnv(s, seed) { var h = seed >>> 0, i; for (i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return ('0000000' + h.toString(16)).slice(-8); }
  /** 로그인 토큰의 전화번호에서 만든 계정 표시. 토큰이 갱신돼도 같다. */
  function ownerOf(token) {
    var t = String(token || ''), dot = t.lastIndexOf('.'), payload = dot > 0 ? t.slice(0, dot) : '', c = payload.indexOf(':');
    if (c <= 0) return '';
    var who = payload.slice(0, c);
    return fnv(who, 2166136261) + fnv(who, 0x9747b28c);
  }
  function current() { try { var K = root.KAuth; return ownerOf(K && K.getToken ? K.getToken() : ''); } catch (e) { return ''; } }

  var bound = current(), mem = {}, leaving = false;
  function key(k) { return k + '::' + bound; }
  var store = {
    getItem: function (k) { if (!bound) return Object.prototype.hasOwnProperty.call(mem, k) ? mem[k] : null; return root.localStorage.getItem(key(k)); },
    setItem: function (k, v) { if (!bound) { mem[k] = String(v); return; } root.localStorage.setItem(key(k), v); },
    removeItem: function (k) { if (!bound) { delete mem[k]; return; } root.localStorage.removeItem(key(k)); },
  };

  /** 지금 로그인 계정이 이 화면의 계정과 같은가. 다르면 화면을 새로 열고 false. */
  function check() {
    if (current() === bound) return true;
    if (!leaving) { leaving = true; try { root.location.reload(); } catch (e) {} }
    return false;
  }

  function draftPrefix() { return bound ? 'u' + bound + '-' : ''; }
  function guidePrefix() { return 'guide-' + draftPrefix(); }
  /** 계정별로 나누는 PDV 항목: 과제 사본, 작성 중인 서류·편지·캠페인. 작성한 서류·양식·첨부·이력은 아니다. */
  function isDraftItem(it) { return !!it && (it.kind === 'guide' || it.kind === 'letter' || it.kind === 'campaign' || (it.kind === 'doc' && it.status !== 'done')); }
  function mine(id) { var s = String(id || ''), p = draftPrefix(); return !!p && (s.indexOf(p) === 0 || s.indexOf('guide-' + p) === 0); }
  function visible(it) { return !isDraftItem(it) || mine(it.id); }

  function caseDb() { return bound ? LEGACY_CASE_DB + '__' + bound : null; }

  /** 계정 분리 전의 브라우저 자료를 한 번 지운다. */
  function purgeLegacy() {
    try {
      var ls = root.localStorage; if (ls.getItem(DONE)) return false;
      LEGACY.forEach(function (k) { ls.removeItem(k); });
      if (root.indexedDB && root.indexedDB.deleteDatabase) root.indexedDB.deleteDatabase(LEGACY_CASE_DB);
      ls.setItem(DONE, '1'); return true;
    } catch (e) { return false; }
  }
  /** PDV 의 계정 분리 전 과제 사본·작성 중 초안을 한 번 지운다. call(op, payload) = PDV 중계. 반환 = 지운 수. 실패하면 다음에 다시 한다. */
  function purgeLegacyDrafts(call) {
    try { if (root.localStorage.getItem(PDV_DONE)) return Promise.resolve(0); } catch (e) { return Promise.resolve(0); }
    return call('list', {}).then(function (r) {
      var old = (r.items || []).filter(function (it) { return isDraftItem(it) && !OWNED.test(String(it.id)); });
      return old.reduce(function (p, it) { return p.then(function () { return call('delete', { id: it.id }); }); }, Promise.resolve()).then(function () {
        root.localStorage.setItem(PDV_DONE, '1'); return old.length;
      });
    });
  }
  /** 같은 탭의 새로 고침 복원 기록이 다른 계정의 것이면 버린다. */
  function clearOtherTabState() {
    try {
      var ss = root.sessionStorage; if (!ss || ss.getItem(TABKEY) === bound) return;
      ['kmail_screen', 'kmail_draft_id', 'kmail_doc'].forEach(function (k) { ss.removeItem(k); });
      var loc = root.location;
      if (loc && /^#doc\//.test(loc.hash || '') && root.history && root.history.replaceState) root.history.replaceState(null, '', loc.pathname + loc.search);
      ss.setItem(TABKEY, bound);
    } catch (e) {}
  }

  purgeLegacy();
  clearOtherTabState();
  var d = root.document;
  if (d && d.addEventListener) {
    root.addEventListener && root.addEventListener('hondi-auth-change', function () { root.setTimeout(check, 0); });
    d.addEventListener('visibilitychange', function () { if (!d.hidden) check(); });
    root.setInterval && root.setInterval(check, 2000);
  }

  var api = { bound: bound, ownerOf: ownerOf, current: current, check: check, store: store, draftPrefix: draftPrefix, guidePrefix: guidePrefix,
    isDraftItem: isDraftItem, mine: mine, visible: visible, caseDb: caseDb, purgeLegacyDrafts: purgeLegacyDrafts };
  root.TaskAccount = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);

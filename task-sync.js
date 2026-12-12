/* ═════════════════════════════════════════════════
   task-sync.js — 과제 동기화(2026-11-29): 같은 계정의 다른 크롬 프로필·기기와 과제를 맞춘다.
   - 원본은 각 브라우저에 그대로 두고, 임시 개인 전용 공간(L1 PocketBase)에 사본을 둔다. 서버는 /task/sync/{pull,push,erase}.
     저장 전에 서버(Worker)가 암호화한다. 사용자가 문구를 입력하지 않는 방식이라 종단간 암호화는 아니다.
   - 맞추는 것: 과제 계획서(식별 카드 포함), 지운 기록(묘비), Event, 메일·서류의 소속 과제. 작성 중인 서류·편지는 이어서 draft-sync.js 가 맞춘다.
     맞추지 않는 것: 업무(Case), 작성한 서류, 재사용 첨부 보관함, 알림 설정.
   - 계정 분리(task-account.js): 모든 기록은 로그인 계정의 자리에 있고, 이 화면의 계정이 로그인 계정과 같을 때만 보내고 받는다.
   - 합치는 규칙: 과제는 더 나중에 고친 쪽이 이긴다. 지우기는 '지운 기록'이 있을 때만 전달한다 — 저장소가 비었다는 이유로는 지우지 않는다.
     다른 쪽 내용으로 바뀌기 전의 이 브라우저 과제는 따로 남긴다(RKEY, 최근 30개).
   - 켜짐: 로그인 때 "내 PC"를 고른 브라우저는 자동. 그 밖에는 과제 화면에서 한 번 눌러 켠다(남의 PC에 과제가 내려받아지지 않게).
   - 다른 계정으로 로그인하면 섞지 않고 멈춘다.
   - 의존: TaskSyncHost(desktop.html: readPlans, writePlans, changed), TaskEvents, TaskLinks, TaskCard, KAuth
   ═════════════════════════════════════════════════ */
(function (root) {
  'use strict';
  var PREF = 'navi_task_sync_pref_v1', DKEY = 'navi_task_sync_device_v1', OKEY = 'navi_task_sync_owner_v1',
    TKEY = 'navi_guide_tombs_v1', RKEY = 'navi_task_sync_replaced_v1', SKEY = 'navi_task_sync_state_v1';
  var MAX_REPLACED = 30, MAX_EVENTS = 2000, SOON_MS = 2500, EVERY_MS = 60000, WATCH_MS = 15000;
  var BAD_ID = { '__proto__': 1, 'constructor': 1, 'prototype': 1 };
  function has(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function obj(v) { return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; }
  function okId(id) { return /^[A-Za-z0-9_-]{1,80}$/.test(id) && !BAD_ID[id]; }
  function num(v) { var n = Number(v); return n > 0 && isFinite(n) ? n : 0; }

  /** 순서가 달라도 내용이 같으면 같은 글 */
  function stable(v) {
    if (Array.isArray(v)) return '[' + v.map(stable).join(',') + ']';
    if (v && typeof v === 'object') return '{' + Object.keys(v).sort().filter(function (k) { return v[k] !== undefined; }).map(function (k) { return JSON.stringify(k) + ':' + stable(v[k]); }).join(',') + '}';
    return JSON.stringify(v === undefined ? null : v);
  }

  // ── 합치기(순수 함수) ─────────────────────────
  function cleanState(s) {
    var out = { v: 1, plans: {}, tombs: {}, events: [], links: {} };
    s = obj(s);
    var P = obj(s.plans), T = obj(s.tombs), L = obj(s.links);
    Object.keys(P).forEach(function (id) {
      var p = P[id];
      // 본문(text)이 아직 없는 새 과제도 이름(title)이 있으면 올린다 — 계획서 없이 만든 과제가 서버에 빠지지 않게
      if (okId(id) && p && (typeof p.text === 'string' || typeof p.title === 'string')) out.plans[id] = Object.assign({}, p, { id: id, text: typeof p.text === 'string' ? p.text : '', updated: num(p.updated) });
    });
    Object.keys(T).forEach(function (id) { if (okId(id) && num(T[id])) out.tombs[id] = num(T[id]); });
    (Array.isArray(s.events) ? s.events : []).forEach(function (e) { if (e && typeof e === 'object' && typeof e.type === 'string' && typeof e.task === 'string' && num(e.at)) out.events.push(e); });
    Object.keys(L).forEach(function (k) { var r = L[k]; if (!BAD_ID[k] && /^(mail|sdraft|ldraft|doc):/.test(k) && r && typeof r.task === 'string') out.links[k] = r; });
    return out;
  }
  function eventKey(e) { return e.item ? e.type + '|' + e.item : e.type + '|' + e.at + '|' + (e.what || ''); }
  function linkTime(r) { var h = Array.isArray(r.hist) && r.hist.length ? num(r.hist[r.hist.length - 1].at) : 0; return Math.max(num(r.at), h); }

  /**
   * local 에 remotes 를 합친다. local 은 이 브라우저의 지금 상태.
   * 반환 { state, removed:[지워야 할 과제 id], replaced:[바뀌기 전의 이 브라우저 과제] }
   */
  function merge(local, remotes) {
    var base = cleanState(local), all = [base].concat((remotes || []).map(cleanState));
    var out = { v: 1, plans: {}, tombs: {}, events: [], links: {} }, removed = [], replaced = [];
    all.forEach(function (s) { Object.keys(s.tombs).forEach(function (id) { if (!(out.tombs[id] >= s.tombs[id])) out.tombs[id] = s.tombs[id]; }); });
    var best = {};
    all.forEach(function (s) {
      Object.keys(s.plans).forEach(function (id) {
        var p = s.plans[id], c = has(best, id) ? best[id] : null;
        // 시각이 같으면 먼저 본 것(이 브라우저)을 둔다. 두 원격끼리는 내용 글의 순서로 정해 어느 브라우저에서나 같은 결과가 나오게 한다.
        if (!c || p.updated > c.p.updated || (p.updated === c.p.updated && !c.local && stable(p) > stable(c.p))) best[id] = { p: p, local: s === base };
      });
    });
    Object.keys(best).forEach(function (id) {
      var p = best[id].p, mine = has(base.plans, id) ? base.plans[id] : null;
      if (has(out.tombs, id) && out.tombs[id] >= p.updated) return;
      if (mine && !best[id].local) {
        if (!p.card && mine.card) p = Object.assign({}, p, { card: mine.card });
        if (mine.text !== p.text || stable(mine.card) !== stable(p.card)) replaced.push(mine);
      }
      out.plans[id] = p;
    });
    Object.keys(base.plans).forEach(function (id) { if (!has(out.plans, id)) { removed.push(id); replaced.push(base.plans[id]); } });   // 지우기 전 내용도 남긴다
    var ev = {}, order = [];
    all.forEach(function (s) {
      s.events.forEach(function (e) {
        var k = eventKey(e);
        if (!has(ev, k)) { ev[k] = e; order.push(k); return; }
        var c = ev[k];
        if ((!c.report && e.report) || (c.report && e.report && stable(e.report) > stable(c.report) && num(e.report.at) > num(c.report.at))) ev[k] = Object.assign({}, c, { report: e.report });
      });
    });
    // 보낸 직후 메일 번호를 몰랐던 Event 에 한쪽에서만 번호가 붙은 경우: 같은 행위를 두 번 남기지 않는다
    var bound = {};
    order.forEach(function (k) { var e = ev[k]; if (e.item) bound[e.type + '|' + e.at + '|' + (e.what || '')] = 1; });
    out.events = order.filter(function (k) { var e = ev[k]; return !!e.item || !bound[e.type + '|' + e.at + '|' + (e.what || '')]; }).map(function (k) { return ev[k]; }).sort(function (a, b) { return a.at - b.at || (eventKey(a) < eventKey(b) ? -1 : 1); }).slice(-MAX_EVENTS);
    all.forEach(function (s) {
      Object.keys(s.links).forEach(function (k) { if (!has(out.links, k) || linkTime(s.links[k]) > linkTime(out.links[k])) out.links[k] = s.links[k]; });
    });
    return { state: out, removed: removed, replaced: replaced };
  }

  // ── 이 브라우저의 상태 ────────────────────────
  function ls() { return root.TaskAccount ? root.TaskAccount.store : root.localStorage; }
  /** 이 화면의 계정이 지금도 로그인 계정인가 — 아니면 보내지도 받지도 않는다 */
  function sameAccount() { return !root.TaskAccount || (!!root.TaskAccount.bound && root.TaskAccount.check()); }
  function readJson(k, d) { try { var v = JSON.parse(ls().getItem(k) || 'null'); return v == null ? d : v; } catch (e) { return d; } }
  function writeJson(k, v) { try { ls().setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
  function readStr(k) { try { return ls().getItem(k) || ''; } catch (e) { return ''; } }
  function writeStr(k, v) { try { ls().setItem(k, v); return true; } catch (e) { return false; } }
  /** 과제를 지웠을 때 부른다(화면의 삭제, PDV 의 지운 기록). */
  function noteDeleted(id, at) {
    if (!okId(String(id))) return;
    var t = obj(readJson(TKEY, {})), when = num(at) || Date.now();
    if (t[id] >= when) return;
    t[id] = when; writeJson(TKEY, t); soon();
  }
  /** 이 과제를 지운 시각(지운 기록이 없으면 0) — PDV 에 남은 옛 사본이 되살아나지 않게 화면이 묻는다 */
  function deletedAt(id) { return num(obj(readJson(TKEY, {}))[id]); }
  function host() { return root.TaskSyncHost; }
  function localState() {
    return cleanState({ v: 1, plans: host().readPlans(), tombs: readJson(TKEY, {}), events: root.TaskEvents ? root.TaskEvents.all() : [], links: root.TaskLinks ? root.TaskLinks.all() : {} });
  }
  /** 합친 결과를 이 브라우저에 쓴다. 읽기부터 쓰기까지 사이에 await 가 없어야 한다. 반환 { ok, changed } */
  function apply(remotes) {
    var before = localState(), m = merge(before, remotes), s = m.state;
    if (stable(before) === stable(s)) return { ok: true, changed: false, state: s };
    if (m.replaced.length) {
      var keep = readJson(RKEY, []);
      keep = (Array.isArray(keep) ? keep : []).concat(m.replaced.map(function (p) { return { at: Date.now(), plan: p }; })).slice(-MAX_REPLACED);
      if (!writeJson(RKEY, keep)) return { ok: false, changed: false, state: before };   // 바뀌기 전 내용을 남기지 못하면 덮어쓰지 않는다
    }
    if (!writeJson(TKEY, s.tombs)) return { ok: false, changed: false, state: before };
    var ok = true;
    if (stable(before.events) !== stable(s.events) && root.TaskEvents) ok = root.TaskEvents.replaceAll(s.events) && ok;
    if (stable(before.links) !== stable(s.links) && root.TaskLinks) ok = root.TaskLinks.replaceAll(s.links) && ok;
    if (stable(before.plans) !== stable(s.plans)) ok = host().writePlans(s.plans, m.removed) !== false && ok;
    // 지워진 과제의 자료·Event 는 지우지 않고 기타로 옮긴다
    m.removed.forEach(function (id) { if (root.TaskLinks) root.TaskLinks.dropTask('guide:' + id); });
    return { ok: ok, changed: true, state: localState() };
  }

  // ── 통신 ─────────────────────────────────────
  var st = { busy: false, again: false, code: '', msg: '', at: 0 }, timer = null, seen = {};
  function ownPc() { try { return /(?:^|;\s*)hondi_pc=own(?:;|$)/.test(String(root.document.cookie || '')); } catch (e) { return false; } }
  function enabled() { var p = readStr(PREF); return p === 'on' || (p !== 'off' && ownPc()); }
  function token() { var K = root.KAuth; try { return K && K.getToken ? K.getToken() : null; } catch (e) { return null; } }
  function device() {
    var d = readStr(DKEY);
    if (/^[a-z0-9]{12,40}$/.test(d)) return d;
    var a = new Uint8Array(12); root.crypto.getRandomValues(a);
    d = Array.prototype.map.call(a, function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
    return writeStr(DKEY, d) ? d : '';
  }
  function api() { return String(root.TASK_SYNC_API || 'https://hondi-proxy.tensor-city.workers.dev') + '/task/sync/'; }
  // KAuth.fetchWithAuth 는 쓰지 않는다 — 주기 호출이 로그인 창을 띄우거나, 공용 PC의 '오래 안 쓰면 로그아웃'을 막으면 안 된다.
  function call(op, body) {
    var t = sameAccount() ? token() : null;
    if (!t) return Promise.reject(Object.assign(new Error('로그인이 필요합니다.'), { code: 'LOGIN_REQUIRED' }));
    return root.fetch(api() + op, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.assign({}, body, { v: 2, phone_verify_token: t })) })
      .then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (j) {
          if (!r.ok || !j.ok) throw Object.assign(new Error(j.message || 'HTTP ' + r.status), { code: j.code || 'HTTP_' + r.status, missing: j.missing });
          return j;
        });
      });
  }
  function set(code, msg) { st.code = code; st.msg = msg || ''; if (code === 'ok') st.at = Date.now(); paintBar(); }

  /** 내려받아 합치고, 달라진 것이 있으면 올린다. */
  function run() {
    if (!host() || !enabled()) { set('off'); return Promise.resolve(false); }
    if (!token() || !sameAccount()) { set('login'); return Promise.resolve(false); }
    if (st.busy) { st.again = true; return Promise.resolve(false); }
    var dev = device(); if (!dev) { set('error', '이 브라우저에 저장할 수 없습니다.'); return Promise.resolve(false); }
    st.busy = true; st.again = false; paintBar();
    var memo = obj(readJson(SKEY, {}));   // { sent: 마지막으로 올린 내용의 요약, ts: 그때의 서버 시각 }
    // 다른 기기의 내용은 이 화면에서 아직 받지 않았으면 다시 받는다(새로 고친 뒤 첫 호출은 전부 받는다).
    return call('pull', { known: seen }).then(function (r) {
      if (!enabled() || !sameAccount()) return false;
      var owner = readStr(OKEY);
      if (owner && owner !== r.account) { set('other'); return false; }
      if (!owner && !writeStr(OKEY, r.account)) { set('error', '이 브라우저에 저장할 수 없습니다.'); return false; }
      var remotes = (r.devices || []).filter(function (d) { return d.state; }).map(function (d) { return d.state; });
      var res = apply(remotes);
      if (!res.ok) { set('error', '이 브라우저의 저장 공간이 부족해 맞추지 못했습니다.'); return false; }
      (r.devices || []).forEach(function (d) { if (d.state) seen[d.id] = d.ts; });
      if (res.changed && host().changed) host().changed();
      var mine = (r.devices || []).filter(function (d) { return d.id === dev && !d.unreadable; })[0];
      var empty = !Object.keys(res.state.plans).length && !Object.keys(res.state.tombs).length && !res.state.events.length && !Object.keys(res.state.links).length;
      var sum = digest(stable(res.state));
      if (empty || (mine && memo.sent === sum && memo.ts === mine.ts)) return drafts(r.account);
      return call('push', { device: dev, state: res.state, account: r.account }).then(function (p) {
        writeJson(SKEY, { sent: sum, ts: p.ts }); seen[dev] = p.ts; return drafts(r.account);
      });
    }).catch(function (e) {
      if (e.code === 'LOGIN_REQUIRED' || e.code === 'TOKEN_EXPIRED') set('login');
      else set('error', String(e.message || e).slice(0, 80));
      return false;
    }).then(function (v) {
      st.busy = false; paintBar();
      if (st.again) soon();
      return v;
    });
  }
  /** 과제를 맞춘 뒤 작성 중인 서류·편지를 맞춘다(draft-sync.js). 서류 쪽 실패는 과제 결과를 바꾸지 않고 따로 알린다. */
  function drafts(account) {
    st.draft = '';
    if (!root.DraftSync || !enabled() || !sameAccount()) { set('ok'); return true; }
    return root.DraftSync.run(call, account).then(function (d) {
      if (d.failed) st.draft = '작성 중인 서류·편지 ' + d.failed + '건을 맞추지 못했습니다: ' + d.why;
      else if (d.kept) st.draft = '두 곳에서 고친 서류·편지가 있어 사본을 따로 남겼습니다.';
      if (d.again) st.again = true;
      set('ok'); return true;
    }, function (e) { st.draft = '작성 중인 서류·편지를 맞추지 못했습니다: ' + String(e.message || e).slice(0, 80); set('ok'); return true; });
  }
  function digest(s) { var h = 2166136261, i; for (i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return s.length + ':' + h.toString(36); }
  function soon() { if (!root.setTimeout || !host() || !enabled()) return; root.clearTimeout(timer); timer = root.setTimeout(run, SOON_MS); }

  function turnOn() { writeStr(PREF, 'on'); seen = {}; return run(); }
  function turnOff() { writeStr(PREF, 'off'); set('off'); }
  function erase() {
    return Promise.resolve(host().confirm('서버에 보관한 과제와 작성 중인 서류·편지의 사본을 모두 지우고 이 브라우저의 동기화를 끕니다. 이 브라우저의 과제는 그대로 남습니다. 동기화가 켜진 다른 창·기기는 다시 올리므로, 그곳에서도 꺼 주세요.')).then(function (yes) {
      if (!yes) return false;
      writeStr(PREF, 'off'); st.busy = true;
      return call('erase', {}).then(function () { try { ls().removeItem(SKEY); ls().removeItem(OKEY); } catch (e) {} seen = {}; st.busy = false; set('off', '서버 사본을 지웠습니다.'); return true; })
        .catch(function (e) { st.busy = false; set('off', '서버 사본을 지우지 못했습니다: ' + String(e.message || e).slice(0, 80)); return false; });
    });
  }

  // ── 화면 ─────────────────────────────────────
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function hm(ms) { var d = new Date(ms), p = function (n) { return (n < 10 ? '0' : '') + n; }; return p(d.getHours()) + ':' + p(d.getMinutes()); }
  /** Material 스타일 단추. 눌리면 잔물결이 번지고, '지금 맞추기'는 맞추는 동안 '맞추는 중…'으로 바뀌어 잠긴다. */
  function btn(act, label, primary) {
    var busy = act === 'now' && st.busy;
    return '<button type="button" class="tk-mbtn' + (primary ? ' tk-mbtn-fill' : '') + (busy ? ' is-busy' : '') + '" data-sync="' + act + '"' + (busy ? ' disabled aria-busy="true"' : '') + '>' + (busy ? '맞추는 중…' : label) + '</button>';
  }
  /** 누른 자리에서 잔물결을 띄운다(클릭이 먹었는지 눈으로 보이게). */
  function ripple(ev) {
    var b = ev.target && ev.target.closest && ev.target.closest('.tk-mbtn'); if (!b || b.disabled) return;
    var d = root.document, r = b.getBoundingClientRect(), s = d.createElement('span'), size = Math.max(r.width, r.height) * 2;
    s.className = 'tk-ripple'; s.style.width = s.style.height = size + 'px';
    s.style.left = (ev.clientX - r.left - size / 2) + 'px'; s.style.top = (ev.clientY - r.top - size / 2) + 'px';
    b.appendChild(s); setTimeout(function () { if (s.parentNode) s.parentNode.removeChild(s); }, 600);
  }
  function innerHtml() {
    if (!enabled()) {
      return '<span class="tk-sub">' + (st.msg ? esc(st.msg) + ' ' : '') + '과제 동기화 꺼짐 — 이 브라우저의 과제는 다른 창·기기에 보이지 않습니다. 켜면 과제 계획서·Event·소속 기록과 작성 중인 서류·편지(첨부 파일 포함)를 나비웹 서버에 암호화해 보관하고 같은 계정끼리 맞춥니다. 입력할 것은 없습니다. 종단간 암호화는 아니어서 서버 운영 쪽은 내용을 볼 수 있습니다.</span>' + btn('on', '동기화 켜기', true) + (readStr(OKEY) ? btn('erase', '서버 사본 삭제') : '');
    }
    var text = st.code === 'login' ? '과제 동기화: 로그인하면 맞춥니다.'
      : st.code === 'other' ? '과제 동기화 멈춤: 이 브라우저의 과제는 다른 계정에서 맞추던 것입니다. 섞이지 않도록 올리지도 내려받지도 않습니다.'
        : st.code === 'error' ? '과제 동기화 실패: ' + st.msg + ' (과제는 이 브라우저에 그대로 있습니다)'
          : st.at ? '과제 동기화 켜짐 · 마지막으로 맞춘 시각 ' + hm(st.at) + (st.draft ? ' · ' + st.draft : '') : '과제 동기화: 맞추는 중입니다.';
    return '<span class="tk-sub' + (st.code === 'error' || st.code === 'other' ? ' bad' : '') + '">' + esc(text) + '</span>' + btn('now', '지금 맞추기') + btn('off', '끄기') + btn('erase', '서버 사본 삭제');
  }
  function barHtml() { return '<div class="tk-sync" id="tk-sync" role="status">' + innerHtml() + '</div>'; }
  function paintBar() { var el = root.document && root.document.getElementById('tk-sync'); if (el) el.innerHTML = innerHtml(); }
  function onClick(ev) {
    var b = ev.target && ev.target.closest && ev.target.closest('[data-sync]'); if (!b || b.disabled) return;
    var a = b.getAttribute('data-sync');
    if (a === 'on') turnOn(); else if (a === 'off') turnOff(); else if (a === 'erase') erase(); else if (a === 'now') { seen = {}; run(); }
  }
  var lastRun = 0, watched = '';
  function tick() {
    var d = root.document; if (!d || d.hidden || !host() || !enabled()) return;
    var now = Date.now(), sum = digest(stable(localState()));
    if (sum !== watched || now - lastRun >= EVERY_MS) { watched = sum; lastRun = now; run(); }
  }
  function start() {
    var d = root.document; if (!d || !d.addEventListener) return;
    d.addEventListener('pointerdown', ripple);
    d.addEventListener('click', onClick);
    d.addEventListener('visibilitychange', function () { if (!d.hidden) run(); });
    root.addEventListener && root.addEventListener('hondi-auth-change', function () { soon(); });
    root.setTimeout(function () { lastRun = Date.now(); run(); }, 3500);
    root.setInterval(tick, WATCH_MS);
  }
  if (root.document && root.document.addEventListener) {
    if (root.document.readyState === 'loading') root.document.addEventListener('DOMContentLoaded', start); else start();
  }

  var api_ = { merge: merge, cleanState: cleanState, apply: apply, run: run, soon: soon, noteDeleted: noteDeleted, deletedAt: deletedAt, enabled: enabled, turnOn: turnOn, turnOff: turnOff, erase: erase, barHtml: barHtml };
  root.TaskSync = api_;
  if (typeof module !== 'undefined' && module.exports) module.exports = api_;
})(typeof window !== 'undefined' ? window : globalThis);

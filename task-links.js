/* ═════════════════════════════════════════════════
   task-links.js — 메일·서류의 소속 과제 기록(2026-11-28, 2026-11-29 소속 규칙)
   - 모든 메일·서류는 정확히 한 과제에 속한다. 기록은 자료 하나에 과제 칸 하나다.
     기록이 없거나 가리키는 과제가 없으면 기본 과제 '기타'(etc)로 읽는다. "연결 해제"는 없고 이동만 있다.
   - 회신 초안은 직접 지정하기 전까지 원래 메일의 과제를 따라간다(by='inherit', src=원래 자료).
   - 과제를 지우면 그 과제의 자료는 기타로 옮긴다.
   - 기록은 이 브라우저(localStorage)에 둔다. 과제 동기화를 켠 경우에만 task-sync.js 가 같은 계정의 다른 브라우저와 맞춘다.
   - 저장하는 것: 자료 번호, 과제 번호, 자료·과제 제목, 종류, 지정 주체, 지정 시각, 이동 이력. 본문은 저장하지 않는다.
   - 자료 번호: 'mail:<메일 id>' · 'sdraft:<임시보관 id>' · 'ldraft:<이 기기의 작성 중 편지 id>' · 'doc:<PDV 서류 id>'
   ═════════════════════════════════════════════════ */
(function (root) {
  'use strict';
  var KEY = 'navi_task_links_v1', PKEY = 'navi_task_links_pending_v1', PEND_TTL = 10 * 60000;
  var ETC = 'etc', ETC_TITLE = '기타', HIST_MAX = 10;
  var mem = {}, exists = null;
  function disk() { return root.TaskAccount ? root.TaskAccount.store : root.localStorage; }
  function read(k, fallback) {
    if (mem[k]) return mem[k];   // 저장에 실패한 값이 있으면 이번 화면에서는 그것이 최신이다
    try { var v = JSON.parse(disk().getItem(k) || 'null'); if (v) return v; } catch (e) {}
    return fallback;
  }
  function write(k, v) {
    try { disk().setItem(k, JSON.stringify(v)); delete mem[k]; return true; } catch (e) { mem[k] = v; return false; }
  }
  function all() { return read(KEY, {}); }
  function get(item) { return all()[item] || null; }
  /** 과제가 있는지 알려 주는 함수(task-home.js 가 등록). 없다고 답한 과제의 자료는 기타로 읽는다. */
  function setResolver(fn) { exists = typeof fn === 'function' ? fn : null; }
  function valid(task) { return !task || task === ETC ? ETC : (!exists || exists(task) ? task : ETC); }
  /** 자료의 소속 과제 — 언제나 과제 하나를 돌려준다. */
  function taskOf(item, depth) {
    var r = get(item); if (!r) return ETC;
    if (r.by === 'inherit' && r.src && r.src !== item && !(depth > 3)) return taskOf(r.src, (depth || 0) + 1);
    return valid(r.task);
  }
  function moved(hist, task, at, by) { return (hist || []).concat([{ task: task, at: at, by: by }]).slice(-HIST_MAX); }
  /** 자료의 소속을 정한다(앞의 소속은 대신한다). task 가 비면 기타. 반환 false = 저장하지 못해 이번에만 유지 */
  function set(item, task, info, now) {
    if (!item) return false;
    var m = all(), prev = m[item], t = String(task || ETC), at = now || Date.now(), by = (info && info.by) || 'user';
    var rec = { task: t, kind: (info && info.kind) || String(item).split(':')[0], label: String((info && info.label) || '').slice(0, 120), box: (info && info.box) || '', taskTitle: t === ETC ? ETC_TITLE : String((info && info.taskTitle) || '').slice(0, 120), by: by, at: prev && prev.task === t ? prev.at : at, hist: prev && prev.task === t ? prev.hist || [] : moved(prev && prev.hist, t, at, by) };
    if (by === 'inherit' && info.src) rec.src = String(info.src);
    m[item] = rec;
    return write(KEY, m);
  }
  /** 기록이 없는 자료(예: 서버가 만든 회신 초안)에 원래 자료의 소속을 따라가게 한다. 이미 기록이 있으면 그대로 둔다. */
  function inherit(item, src, info, now) {
    if (!item || !src || get(item)) return false;
    return set(item, taskOf(src), Object.assign({}, info, { by: 'inherit', src: src }), now);
  }
  /** 자료 자체를 지웠을 때 그 기록을 없앤다. 소속을 바꾸는 데에는 쓰지 않는다(set 으로 옮긴다). */
  function remove(item) { var m = all(); if (!m[item]) return; delete m[item]; write(KEY, m); }
  /** 한 과제에 속한다고 기록된 자료 [{item, kind, label, box, at}] — 최근에 옮긴 것이 먼저. 기타는 기록이 있는 것만 나온다. */
  function forTask(task) {
    var m = all();
    return Object.keys(m).filter(function (k) { return taskOf(k) === task; }).map(function (k) { return Object.assign({ item: k }, m[k]); }).sort(function (a, b) { return b.at - a.at; });
  }
  function counts(task) {
    var c = { mail: 0, doc: 0 };
    forTask(task).forEach(function (x) { if (x.item.indexOf('doc:') === 0) c.doc++; else c.mail++; });
    return c;
  }
  /** 과제를 지우면 그 과제의 자료는 기타로 옮긴다(자료도 기록도 남는다). 반환 = 옮긴 수 */
  function dropTask(task, now) {
    if (!task || task === ETC) return 0;
    var m = all(), n = 0, at = now || Date.now();
    Object.keys(m).forEach(function (k) {
      if (m[k].task !== task) return;
      m[k] = Object.assign({}, m[k], { task: ETC, taskTitle: ETC_TITLE, at: at, hist: moved(m[k].hist, ETC, at, 'task-deleted') }); n++;
    });
    if (n) write(KEY, m);
    if (root.TaskEvents) root.TaskEvents.dropTask(task);
    return n;
  }
  /** 보낸 직후에는 메일 번호를 모를 수 있다: 제목과 보낸 시각을 적어 두었다가 보낸메일함을 불러올 때 맞춘다. */
  function pend(task, subject, now) {
    if (!subject) return;
    var t = now || Date.now(), list = read(PKEY, []).filter(function (p) { return t - p.at < PEND_TTL; });
    list.push({ task: task || ETC, subject: String(subject), at: t });
    write(PKEY, list.slice(-20));
  }
  /** items = [{id, subject, created}] (보낸메일함). 제목이 같고 보낸 시각이 2분 안인 메일 하나에만 연결한다. */
  function matchPending(items, now) {
    var t = now || Date.now(), list = read(PKEY, []), rest = [], done = 0;
    if (!list.length) return 0;
    list.forEach(function (p) {
      var hits = (items || []).filter(function (m) { var c = Date.parse(String(m.created || '').replace(' ', 'T')); return String(m.subject || '') === p.subject && !isNaN(c) && Math.abs(c - p.at) <= 2 * 60000 && !get('mail:' + m.id); });
      if (hits.length === 1) { set('mail:' + hits[0].id, p.task, { kind: 'mail', label: p.subject, box: 'sent' }, t); if (root.TaskEvents) root.TaskEvents.bindItem(p.subject, p.at, 'mail:' + hits[0].id); done++; }
      else if (t - p.at < PEND_TTL) rest.push(p);
    });
    write(PKEY, rest);
    return done;
  }
  /** 과제 동기화(task-sync.js)가 합친 기록으로 바꾼다. */
  function replaceAll(m) { return write(KEY, m && typeof m === 'object' ? m : {}); }
  var api = { replaceAll: replaceAll, ETC: ETC, ETC_TITLE: ETC_TITLE, get: get, set: set, inherit: inherit, taskOf: taskOf, setResolver: setResolver, valid: valid, remove: remove, forTask: forTask, counts: counts, dropTask: dropTask, pend: pend, matchPending: matchPending, all: all, _KEY: KEY };
  root.TaskLinks = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);

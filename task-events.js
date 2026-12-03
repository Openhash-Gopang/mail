/* ═════════════════════════════════════════════════
   task-events.js — Task 와 Event(2026-11-29)
   - 어느 한 과제가 곧 Task 이고, 어느 한 과제를 이행하는 일련의 행위가 Event 다.
   - Event 는 실제로 한 행위만 적는다(앞으로 할 것은 '할 일'). 모든 Event 는 Task 하나에만 속하며, 과제를 정하지 않은 행위는 '기타'에 속한다.
   - 메일·서류에서 나온 Event 는 그 자료의 소속(task-links.js)을 따른다. 자료를 다른 과제로 옮기면 Event 도 함께 옮겨진다.
   - 기록하는 행위는 '메일 보내기'와 '메일 받기'다. 보내기는 서버가 발송 요청에 성공으로 답한 뒤에만 적는다(상대의 수신 확인이 아니다).
     받기는 사용자가 그 받은 메일의 과제를 정한 뒤에만 적는다(task-replies.js). AI 를 쓰지 않는다.
   - 보관: 이 브라우저(localStorage). 과제 동기화를 켠 경우에만 task-sync.js 가 같은 계정의 다른 브라우저와 맞춘다. 메일 본문은 저장하지 않는다.
   ═════════════════════════════════════════════════ */
(function (root) {
  'use strict';
  var KEY = 'navi_task_events_v1', MAX = 2000, ETC = 'etc';
  var TYPES = { 'mail.sent': '메일 보내기', 'mail.received': '메일 받기', 'step.run': '업무 실행' };
  var mem = null;
  function disk() { return root.TaskAccount ? root.TaskAccount.store : root.localStorage; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function cut(s, n) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, n); }
  function all() {
    if (mem) return mem;   // 저장에 실패한 값이 있으면 이번 화면에서는 그것이 최신이다
    try { var v = JSON.parse(disk().getItem(KEY) || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; }
  }
  function write(list) {
    var l = list.slice(-MAX);
    try { disk().setItem(KEY, JSON.stringify(l)); mem = null; return true; } catch (e) { mem = l; return false; }
  }
  /** Event 의 소속 Task — 언제나 하나 */
  function taskOf(ev) {
    var L = root.TaskLinks;
    if (L && ev.item && L.get(ev.item)) return L.taskOf(ev.item);
    return L && L.valid ? L.valid(ev.task) : ev.task || ETC;
  }
  /** 메일 보내기 Event. info = { task, item, subject, to, cc, bcc, attachments, who, why }. 같은 메일은 한 번만 적는다. { event, saved } */
  function mailSent(info, now) {
    var list = all(), at = now || Date.now(), item = info.item || '';
    if (item) { var dup = list.filter(function (e) { return e.type === 'mail.sent' && e.item === item; })[0]; if (dup) return { event: dup, saved: true }; }
    var to = (info.to || []).slice(0, 20).map(function (x) { return cut(x, 120); });
    var extra = [];
    if ((info.cc || []).length) extra.push('참조 ' + info.cc.length + '명');
    if ((info.bcc || []).length) extra.push('숨은참조 ' + info.bcc.length + '명');
    var ev = { id: 'e' + at.toString(36) + '-' + list.length, type: 'mail.sent', task: info.task || ETC, item: item, at: at,
      who: cut(info.who, 120), withWhom: to.join(', ') + (extra.length ? ' (' + extra.join(', ') + ')' : ''), where: '나비웹 메일 쓰기',
      what: cut(info.subject, 120) || '(제목 없음)', how: '‘보내기’를 눌러 발송' + (info.attachments ? ' · 첨부 ' + info.attachments + '개' : ''), why: cut(info.why, 200) };
    var saved = write(list.concat([ev]));
    return { event: ev, saved: saved };
  }
  /** 메일 받기 Event. info = { task, item, subject, from, at(메일이 들어온 시각) }. 같은 메일은 한 번만 적는다. { event, saved } */
  function mailReceived(info) {
    var list = all(), item = info.item || '', at = info.at || Date.now();
    var dup = list.filter(function (e) { return e.type === 'mail.received' && e.item === item; })[0];
    if (dup) return { event: dup, saved: true };
    var ev = { id: 'e' + at.toString(36) + '-r' + list.length, type: 'mail.received', task: info.task || ETC, item: item, at: at,
      who: cut(info.from, 120) || '(보낸 사람 모름)', withWhom: '나', where: '나비웹 받은메일함',
      what: cut(info.subject, 120) || '(제목 없음)', how: cut(info.how, 160) || '받은 메일을 사용자가 이 Task에 붙임', why: '' };
    var saved = write(list.concat([ev]));
    return { event: ev, saved: saved };
  }
  /** 업무 실행 Event — 나비웹 도우미에 일을 맡긴 행위(K-Execute 단계 또는 AC 의 직접 호출). 맡긴 것까지만 적고 끝났다고 적지 않는다.
   *  info = { task, seq, total, what, mode('helper'), slot, who, why }. 같은 Task 의 같은 단계는 한 번만 적는다. { event, saved } */
  function stepRun(info) {
    var list = all(), at = info.at || Date.now(), task = info.task || ETC, seq = info.seq || 0;
    if (seq) { var dup = list.filter(function (e) { return e.type === 'step.run' && e.task === task && e.seq === seq; })[0]; if (dup) return { event: dup, saved: true }; }
    var ev = { id: 'e' + at.toString(36) + '-s' + list.length, type: 'step.run', task: task, item: '', seq: seq, at: at,
      who: cut(info.who, 120) || '나만의 AI 비서', withWhom: '나비웹 도우미' + (info.slot ? ' (' + cut(info.slot, 60) + ')' : ''), where: '나비웹 도우미(Chrome 확장)',
      what: cut(info.what, 160) || '(내용 없음)', how: (seq && info.total ? info.total + '단계 중 ' + seq + '단계 · ' : '') + '사용자 승인 뒤 도우미에 맡김(완료 여부는 도우미 작업 화면에서 확인)', why: cut(info.why, 200) };
    var saved = write(list.concat([ev]));
    return { event: ev, saved: saved };
  }
  /** '메일 받기' Event 에 일머리 SP 의 보고를 적는다(task-report.js). 보고는 따로 Event 가 아니다. */
  function setReport(id, report) {
    var list = all();
    for (var i = 0; i < list.length; i++) if (list[i].id === id) { list[i] = Object.assign({}, list[i], { report: report }); return write(list); }
    return false;
  }
  /** 보낸 직후 메일 번호를 몰랐던 Event 에, 보낸메일함에서 찾은 번호를 붙인다. */
  function bindItem(subject, sentAt, item) {
    var list = all(), what = cut(subject, 120);
    for (var i = list.length - 1; i >= 0; i--) {
      var e = list[i];
      if (!e.item && e.what === what && Math.abs(e.at - sentAt) < 10000) { list[i] = Object.assign({}, e, { item: item }); write(list); return true; }
    }
    return false;
  }
  /** 과제 동기화(task-sync.js)가 합친 목록으로 바꾼다. */
  function replaceAll(list) { return write(Array.isArray(list) ? list : []); }
  /** 과제를 지우면 그 과제의 Event 는 지우지 않고 기타로 옮긴다. */
  function dropTask(task) {
    if (!task || task === ETC) return 0;
    var n = 0, list = all().map(function (e) { if (e.task !== task) return e; n++; return Object.assign({}, e, { task: ETC }); });
    if (n) write(list);
    return n;
  }
  /** 한 Task 의 Event — 최근 것이 먼저 */
  function forTask(task) { return all().filter(function (e) { return taskOf(e) === task; }).sort(function (a, b) { return b.at - a.at; }); }
  function stamp(ms) { return new Date(ms + 9 * 3600000).toISOString().slice(0, 16).replace('T', ' '); }
  var opened = {};   // 펼쳐 둔 Event — 화면을 다시 그려도 그대로 펼친다
  /** Event 의 메일 링크. 메일 번호를 아직 모르면 보낸메일함을 열게 한다(열 때 번호를 맞춘다). */
  function mailLinkHtml(e) {
    if (e.type === 'mail.received') return '<div class="tk-evlink"><button type="button" class="tk-link" data-act="file-open" data-item="' + esc(e.item) + '" data-box="inbox">메일 열기 →</button><span>보낸 사람 주소가 실제 그곳인지는 확인하지 않았습니다.</span></div>';
    if (e.type !== 'mail.sent') return '';
    var linked = String(e.item || '').indexOf('mail:') === 0;
    return '<div class="tk-evlink"><button type="button" class="tk-link" data-act="file-open" data-item="' + esc(linked ? e.item : 'mail:') + '" data-box="sent">' + (linked ? '메일 열기 →' : '보낸메일함에서 찾기 →') + '</button>' + (linked ? '' : '<span>아직 이 Event에 메일을 연결하지 못했습니다.</span>') + '</div>';
  }
  /** 받은 Event 의 상세에 두는 일머리 SP 보고. 다음 지시 단추는 위의 보고 칸과 "확인 필요"에만 둔다. */
  function reportHtml(e) {
    if (e.type !== 'mail.received' || !root.TaskReport) return '';
    return '<div class="tk-rpbox"><b>일머리 SP 보고</b>' + root.TaskReport.html(e, taskOf(e), false) + '</div>';
  }
  /** 목록에는 한 줄만 보이고, 누르면 상세 내용과 메일 링크가 펼쳐진다. */
  function itemHtml(e) {
    var rows = [['누가', e.who || '나'], ['누구에게', e.withWhom], ['언제', stamp(e.at) + ' (한국 시각)'], ['어디서', e.where], ['무엇을', e.what], ['어떻게', e.how], ['왜', e.why || '적지 않음']];
    return '<li class="tk-ev"><details data-evid="' + esc(e.id) + '"' + (opened[e.id] ? ' open' : '') + '><summary><time>' + stamp(e.at).slice(0, 10) + '</time><b>' + esc(TYPES[e.type] || e.type) + '</b><span class="tk-evline">' + esc((e.type === 'mail.received' ? e.who + ' · ' : e.withWhom ? e.withWhom + ' · ' : '') + e.what) + '</span></summary>' +
      '<div class="tk-evbody"><dl>' + rows.map(function (r) { return '<dt>' + r[0] + '</dt><dd>' + esc(r[1]) + '</dd>'; }).join('') + '</dl>' + mailLinkHtml(e) + reportHtml(e) + '<span class="tk-tag off">' + (e.type === 'mail.received' ? '확인 후 기록' : '자동 기록') + '</span></div></details></li>';
  }
  if (root.document && root.document.addEventListener) root.document.addEventListener('toggle', function (ev) {
    var d = ev.target, id = d && d.getAttribute && d.getAttribute('data-evid');
    if (id) { if (d.open) opened[id] = 1; else delete opened[id]; }
  }, true);
  /** 자동 Event 와 계획서에 적힌 기록([{date, text}])을 날짜순으로 한 목록에. */
  /** extra = 완료한 서류 작성 등 [{date, at, html}]. hasOpen = 위에 진행 중인 것이 따로 보이는가 */
  function listHtml(task, written, extra, hasOpen) {
    var rows = forTask(task).map(function (e) { return { date: stamp(e.at).slice(0, 10), at: e.at, html: itemHtml(e) }; })
      .concat((written || []).map(function (w, i) { return { date: w.date || '', at: -i, html: '<li><time>' + esc(w.date || '날짜 없음') + '</time><div>' + esc(w.text) + ' <span class="tk-tag off">계획서의 기록</span></div></li>' }; }));
    rows = rows.concat(extra || []);
    rows.sort(function (a, b) { return b.date.localeCompare(a.date) || b.at - a.at; });
    return rows.length ? '<ol class="tk-tl">' + rows.map(function (r) { return r.html; }).join('') + '</ol>' : hasOpen ? '' : '<div class="tk-empty">아직 Event가 없습니다.</div>';
  }
  var DEF = '<div class="tk-def" data-notice="task-event-def"><p><b>Task</b> 어느 한 과제가 곧 Task입니다.</p><p><b>Event</b> 어느 한 과제를 이행하는 일련의 행위입니다. 한 행위를 시간 순서로 남기며, 앞으로 할 것은 ‘할 일’입니다.</p></div>';

  var api = { TYPES: TYPES, DEF: DEF, mailSent: mailSent, mailReceived: mailReceived, stepRun: stepRun, setReport: setReport, bindItem: bindItem, dropTask: dropTask, forTask: forTask, taskOf: taskOf, listHtml: listHtml, all: all, replaceAll: replaceAll, _KEY: KEY };
  root.TaskEvents = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);

/* ═════════════════════════════════════════════════
   task-home.js — 과제(2026-11-28): 과제 목록과 과제 상세
   - 과제는 하나의 일(예: 특허 출원 한 건, 민사 소송 한 건) 단위다. 메일·서류·메일 캠페인은 과제가 아니므로 목록에 넣지 않는다
     (메일 캠페인은 메일 탭의 "캠페인" 함 = mail-campaigns.js). 메일·서류는 과제에 연결해서 본다.
   - 목록에 올리는 것: 길잡이 계획서(자체 진행), 업무(Case: 맡은 일·맡긴 일·자체 진행). 나비 비서의 내부 원장(case_id 'assistant')은 뺀다.
   - 새 저장소를 만들지 않는다. 계획서·업무는 이 기기의 기록이다.
   - "확인 필요"의 건수와 왼쪽 메뉴 "일머리"의 숫자는 같은 계산(todayItems)을 쓴다.
   - 모든 메일·서류는 과제 하나에 속한다(task-links.js, 이 기기에만 저장). 정하지 않은 것은 기본 과제 '기타'다.
     기타는 목록에 넣지 않고 목록 아래에 따로 둔다. 아직 없는 것: 받은 메일의 자동 판정, AI 비서의 제출 대행 기록.
   - 과제 식별 카드(번호·상대·확인한 주소)는 task-card.js.
   - 의존(desktop.html 의 TaskHomeHost 로 주입): 계획서 읽기·저장·열기, 알림 계산, 확인창.
   ═════════════════════════════════════════════════ */
(function (root) {
  'use strict';
  var ROLE = { solo: '자체 진행', provider: '맡은 일', consumer: '맡긴 일' };
  var LEDGER_ID = 'assistant';   // assistant-core.js 의 원장 — 비서의 내부 기록이지 사용자의 과제가 아니다
  var STAGES = ['진행 중', '개시 전', '보류', '완료'];
  var CASE_STAGE = { proposed: '개시 전', agreed: '개시 전', active: '진행 중', closing: '진행 중', on_hold: '보류', closed: '완료', archived: '완료', declined: '성립 안 됨', expired: '성립 안 됨' };
  var CASE_NOTE = { proposed: '합의 확인이 필요합니다', agreed: '진행 시작 전입니다', closing: '종료 협의 중입니다' };
  function freshView() { return { role: 'all', stage: 'open', q: '', open: null, tab: 'todo', select: false, sel: {}, more: false }; }
  var view = freshView();
  var cases = [], findings = [], work = null, bound = false, seq = 0, histOn = null, dueOpen = false;

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function host() { return root.TaskHomeHost; }
  function field(text, k) { var m = new RegExp('^\\s*(?:[-*]\\s*)?' + k + '\\s*[:：]\\s*(.*)$', 'm').exec(String(text || '')); return m ? m[1].trim() : ''; }
  function dateIn(s) { return (/(\d{4}-\d{2}-\d{2})/.exec(String(s || '')) || [])[1] || ''; }
  /** 한국 시각의 날짜(YYYY-MM-DD) */
  function kstDay(iso) { var t = Date.parse(iso); return isNaN(t) ? '' : new Date(t + 9 * 3600000).toISOString().slice(0, 10); }
  function dday(d, today) {
    var n = Math.round((Date.parse(d) - Date.parse(today)) / 864e5);
    if (!d || isNaN(n)) return { text: '', cls: '' };
    return { text: n < 0 ? 'D+' + (-n) + ' 지남' : n === 0 ? '오늘' : 'D-' + n, cls: n < 0 ? 'late' : n <= 3 ? 'soon' : '' };
  }
  /** 식별 코드: 과제의 고유 id 에서 계산하므로 같은 과제는 어느 기기에서나 같은 코드다. T + 만든 해(두 자리) + 5자. */
  function taskNo(id, createdMs) {
    var h = 2166136261, s = String(id), i;
    for (i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    var A = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ', out = '';
    for (i = 0; i < 5; i++) { out += A.charAt(h & 31); h = h >>> 5; }
    var y = createdMs ? new Date(createdMs + 9 * 3600000).getUTCFullYear() : NaN;
    return 'T' + (y >= 2000 ? String(y).slice(2) : '00') + '-' + out;
  }
  /** 계획서의 할 일: [{done, name, due, line}] (line = 원문 줄 번호) */
  function todosOf(text) {
    var out = [];
    String(text || '').replace(/\r/g, '').split('\n').forEach(function (l, i) {
      var m = /^\s*[-*]\s*\[( |x|X)\]\s*(.*)$/.exec(l); if (!m) return;
      var parts = m[2].split('|');
      out.push({ done: m[1] !== ' ', name: parts[0].trim(), due: dateIn(parts.slice(1).join('|')), line: i });
    });
    return out;
  }
  /** "## 기록" 아래의 줄: [{date, text}] — 최근 것이 먼저 */
  function logsOf(text) {
    var on = false, out = [];
    String(text || '').replace(/\r/g, '').split('\n').forEach(function (l) {
      var h = /^\s*##\s*(.*)$/.exec(l); if (h) { on = h[1].trim() === '기록'; return; }
      if (!on) return;
      var m = /^\s*[-*]\s+(.*)$/.exec(l); if (!m || !m[1].trim()) return;
      var d = /^(\d{4}-\d{2}-\d{2})\s*[:：]?\s*(.*)$/.exec(m[1].trim());
      out.push({ date: d ? d[1] : '', text: d ? d[2] : m[1].trim(), i: out.length });
    });
    return out.sort(function (a, b) { return b.date.localeCompare(a.date) || b.i - a.i; });
  }
  /** "## 기록" 절 끝에 한 줄을 더한다(절이 없으면 만든다). 다른 줄은 건드리지 않는다. */
  function addLog(text, day, msg) {
    var lines = String(text || '').replace(/\r/g, '').split('\n'), entry = '- ' + day + ' ' + String(msg).replace(/\s*\n\s*/g, ' ').trim(), at = -1, i;
    for (i = 0; i < lines.length; i++) if (/^\s*##\s*기록\s*$/.test(lines[i])) { at = i; break; }
    if (at < 0) return String(text || '').replace(/\s+$/, '') + '\n\n## 기록\n' + entry + '\n';
    var end = at + 1; while (end < lines.length && !/^\s*##\s/.test(lines[end])) end++;
    while (end > at + 1 && !lines[end - 1].trim()) end--;
    lines.splice(end, 0, entry);
    return lines.join('\n');
  }
  function toggleTodo(text, lineNo) {
    var lines = String(text || '').replace(/\r/g, '').split('\n');
    if (lines[lineNo] != null) lines[lineNo] = lines[lineNo].replace(/^(\s*[-*]\s*)\[( |x|X)\]/, function (_, p, c) { return p + (c === ' ' ? '[x]' : '[ ]'); });
    return lines.join('\n');
  }

  /** 계획서에 할 일 한 줄을 더한다: 마지막 할 일 줄 뒤, 없으면 '## 할 일' 절 끝, 그것도 없으면 그 절을 만든다. 기한은 "이름 | YYYY-MM-DD" 꼴로 적는다. */
function addTodo(text, name, due) {
var lines = String(text || '').replace(/\r/g, '').split('\n'), entry = '- [ ] ' + String(name).replace(/[|\n]/g, ' ').trim() + (due ? ' | ' + due : ''), last = -1, at = -1, i;
for (i = 0; i < lines.length; i++) if (/^\s*[-*]\s*\[( |x|X)\]/.test(lines[i])) last = i;
if (last >= 0) { while (last + 1 < lines.length && /^\s+[·•\-*]\s*[^:：\s][^:：]{0,5}\s*[:：]/.test(lines[last + 1])) last++; lines.splice(last + 1, 0, entry); return lines.join('\n'); }   // 구조형 계획서: 마지막 항목의 세부 줄(  · 사이트: …) 뒤에 넣는다
for (i = 0; i < lines.length; i++) if (/^\s*##\s*할 일\s*$/.test(lines[i])) { at = i; break; }
if (at < 0) return String(text || '').replace(/\s+$/, '') + '\n\n## 할 일\n' + entry + '\n';
var end = at + 1; while (end < lines.length && !/^\s*##\s/.test(lines[end])) end++;
while (end > at + 1 && !lines[end - 1].trim()) end--;
lines.splice(end, 0, entry);
return lines.join('\n');
}
function guideRow(p) {
    var t = p.text, st = field(t, '상태'), verdict = field(t, '판정');
    var stage = verdict || st === '종료' ? '완료' : st === '보류' ? '보류' : st === '준비' ? '개시 전' : '진행 중';
    var open = todosOf(t).filter(function (x) { return !x.done; });
    open.sort(function (a, b) { return (a.due || '9999').localeCompare(b.due || '9999') || a.line - b.line; });
    var created = Number((/^g(\d{12,})/.exec(p.id) || [])[1]) || 0;
    return { key: 'guide:' + p.id, id: p.id, source: 'guide', role: 'solo', title: p.title || '제목 없는 과제', no: taskNo(p.id, created), stage: stage,
      stageNote: verdict || (st && st !== stage && st !== '진행' && st !== '준비' && st !== '종료' ? st : ''), next: stage === '완료' ? '' : open[0] ? open[0].name : '', due: stage === '완료' ? '' : (open[0] && open[0].due) || dateIn(field(t, '마감')), updated: p.updated || 0, need: '' };
  }
  function caseRow(c) {
    var role = c.mode === 'solo' ? 'solo' : c.my_side === 'provider' ? 'provider' : 'consumer';
    var stage = CASE_STAGE[c.state] || '진행 중', over = stage === '완료' || stage === '성립 안 됨';
    var dl = (c.deadlines || []).slice().sort(function (a, b) { return String(a.due).localeCompare(String(b.due)); })[0];
    var created = Date.parse(c.created_at) || 0;
    return { key: 'case:' + c.case_id, id: c.case_id, source: 'case', role: role, title: c.title || '제목 없는 과제', no: taskNo(c.case_id, created), stage: stage,
      stageNote: c.state === 'archived' ? '보관' : c.state === 'closing' ? '종료 협의 중' : c.state === 'agreed' ? '합의됨' : c.state === 'proposed' ? '제안됨' : '',
      next: !over && dl ? dl.label : '', due: !over && dl ? kstDay(dl.due) : '', updated: Date.parse(c.updated_at) || created, need: CASE_NOTE[c.state] || '' };
  }
  /** 두 곳의 기록(계획서·업무)을 한 목록으로. alerts = 길잡이 알림 [{id, sev, msg}] */
  function buildRows(plans, caseList, alerts) {
    var rows = Object.keys(plans || {}).map(function (k) { return plans[k]; }).filter(function (p) { return p && p.text; }).map(guideRow)
      .concat((caseList || []).filter(function (c) { return c && c.case_id !== LEDGER_ID; }).map(caseRow));
    rows.forEach(function (r) {
      if (r.source !== 'guide') return;
      var a = (alerts || []).filter(function (x) { return x.id === r.id; })[0];
      if (a) r.need = String(a.msg).replace(/^「[\s\S]*?」\s*/, '');
    });
    var order = { '진행 중': 0, '개시 전': 1, '보류': 2, '완료': 3, '성립 안 됨': 4 };
    return rows.sort(function (a, b) { return order[a.stage] - order[b.stage] || (a.due || '9999').localeCompare(b.due || '9999') || b.updated - a.updated; });
  }
  /** "확인 필요": 길잡이 알림 + 업무의 지난·7일 안 기한과 내 확인이 필요한 상태 + 비서의 응답·청구 알림.
      같은 업무의 기한은 한 번만 센다(비서의 기한 알림은 여기의 기한 계산과 겹치므로 뺀다). */
  function todayItems(rows, alerts, today, notes) {
    var byKey = {}; rows.forEach(function (r) { byKey[r.key] = r; });
    function item(key, sev, tagText, title, text) { return { key: key, sev: sev, tag: tagText, title: title, text: text, msg: '「' + title + '」 ' + text }; }
    var out = (alerts || []).filter(function (a) { return a.sev >= 2; }).map(function (a) {
      var r = byKey['guide:' + a.id], title = r ? r.title : (/^「([\s\S]*?)」/.exec(a.msg) || [])[1] || '';
      return { key: 'guide:' + a.id, sev: a.sev, tag: '기한', title: title, text: String(a.msg).replace(/^「[\s\S]*?」\s*/, ''), msg: a.msg };
    });
    rows.forEach(function (r) {
      if (r.stage === '완료' || r.stage === '성립 안 됨') return;
      if (r.source !== 'case') return;
      if (r.due) { var n = Math.round((Date.parse(r.due) - Date.parse(today)) / 864e5); if (n <= 7) out.push(item(r.key, n <= 3 ? 3 : 2, '기한', r.title, r.next + ' 기한 ' + dday(r.due, today).text)); }
      if (r.need && r.stage === '개시 전') out.push(item(r.key, 2, '확인', r.title, r.need));
    });
    (notes || []).forEach(function (f) {
      var r = byKey['case:' + f.case_id];
      if (!r || f.severity < 2 || f.kind === 'deadline' || r.stage === '완료' || r.stage === '성립 안 됨') return;
      if (r.need && f.sub === 'close_response') { out = out.filter(function (x) { return !(x.key === r.key && x.tag === '확인'); }); }
      out.push(item(r.key, f.severity, '비서 알림', r.title, String(f.text || '')));
    });
    return out.sort(function (a, b) { return b.sev - a.sev; });
  }
  function isOver(r) { return r.stage === '완료' || r.stage === '성립 안 됨'; }
  /** stage: 'open'(미완료) · 'all' · 단계 이름. '완료'에는 성립 안 됨도 함께 보인다. */
  function filterRows(rows, role, stage, q, recOf) {
    var cond = typeof q === 'string' ? { text: q, field: 'all' } : q || {}, needle = String(cond.text || '').trim().toLowerCase();
    return rows.filter(function (r) {
      if (!((role === 'all' || r.role === role) && (stage === 'all' || (stage === 'open' ? !isOver(r) : stage === '완료' ? isOver(r) : r.stage === stage)))) return false;
      var H = root.Hub, rec = recOf ? recOf(r) : { fields: { title: r.title, no: r.no, next: r.next }, dates: { due: [r.due], event: [] } };
      if (H && H.match) return H.match(cond, rec);
      return !needle || (r.title + ' ' + r.no + ' ' + r.next).toLowerCase().indexOf(needle) >= 0;
    });
  }
  /** 과제 한 줄의 검색 자료: 이름·식별 코드·다음 할 일·Event 와, 기한·Event 날짜 */
  function searchRec(r) {
    var ev = activities(r.key, writtenOf(r.key));
    return { fields: { title: r.title, no: r.no, next: r.next, event: ev.map(function (a) { return a.name + ' ' + a.what; }).join('\n') }, dates: { due: [r.due], event: ev.map(function (a) { return a.date; }) } };
  }
  /** 계획서의 '상태:' 줄을 바꾼다(없으면 제목 아래에 더한다). 다른 줄은 건드리지 않는다. */
  function setStatus(text, value) {
    var lines = String(text || '').replace(/\r/g, '').split('\n');
    for (var i = 0; i < lines.length; i++) {
      var m = /^(\s*(?:[-*]\s*)?상태\s*[:：]\s*).*$/.exec(lines[i]);
      if (m) { lines[i] = m[1] + value; return lines.join('\n'); }
    }
    var at = /^\s*#/.test(lines[0] || '') ? 1 : 0;
    lines.splice(at, 0, '상태: ' + value);
    return lines.join('\n');
  }

  // ── 화면 ───────────────────────────────────────────────
  function box() { return root.document && root.document.getElementById('task-root'); }
  function caseOn() { return !!(root.CaseUI && root.CaseUI.enabled()); }
  function links() { return root.TaskLinks || null; }
  /** 지워진 계획서(다른 곳에서 지운 것 포함)를 가리키는 자료는 기타로 읽는다. 업무(Case)는 늦게 읽히므로 여기서 판단하지 않는다. */
  function useResolver() { var L = links(); if (L && L.setResolver) L.setResolver(function (k) { return k.indexOf('guide:') !== 0 || !host() || !!host().plans()[k.slice(6)]; }); }
  var ETC_CARD = '<button type="button" class="tk-etc" data-act="open" data-key="etc"><b>기타</b><span>어느 과제인지 정하지 않은 메일·서류가 속합니다.</span></button>';
  function loadCases() {
    if (!caseOn()) return Promise.resolve([]);
    var H = root.CaseHost;
    return (H ? H.initLocal().catch(function () {}) : Promise.resolve()).then(function () { return root.CaseUI._store().listCases(); });
  }
  function loadNotes() {
    var A = root.CaseAssist;
    return caseOn() && A && A.findings ? Promise.resolve(A.findings()).catch(function () { return []; }) : Promise.resolve([]);
  }
  function rowsNow() { return buildRows(host().plans(), cases, host().alerts()); }
  /** 답장으로 보이는 받은 메일(task-replies.js)은 "확인 필요"의 맨 앞에 둔다. */
  function replyItems() {
    return (root.TaskReplies ? root.TaskReplies.candidates() : []).map(function (c) { return { key: c.task, sev: 3, tag: '답장 확인', title: c.taskTitle, text: replyText(c), msg: '「' + c.taskTitle + '」 ' + replyText(c), reply: c }; });
  }
  function replyText(c) { return '“' + c.subject + '” (' + c.from + ') — 이 Task의 답장인가요? 근거: ' + c.reasons.join(', ') + '. ' + (c.warn ? c.warn + ' ' : '') + '보낸 사람이 실제 그곳인지는 확인하지 않았습니다.' + (root.TaskReport ? ' ‘맞음’을 누르면 이 메일의 제목·본문을 Claude(Haiku)에 보내 요약합니다.' : ''); }
  /** 다음 지시를 기다리는 일머리 SP 의 답장 보고(task-report.js). open = { 과제 key: 제목 } */
  function reportBoxes(task) {
    return (root.TaskReport ? root.TaskReport.pending(task) : []).map(function (e) { return '<div class="tk-reply tk-report"><span class="tk-tag run">일머리 SP 보고</span><p>“' + esc(e.what) + '”</p>' + root.TaskReport.html(e, task, true) + '</div>'; }).join('');
  }
  function reportItems(rows) {
    if (!root.TaskReport) return [];
    var title = {}; rows.forEach(function (r) { if (!isOver(r)) title[r.key] = r.title; });
    return root.TaskReport.pending().map(function (e) {
      var k = root.TaskEvents.taskOf(e);
      return title[k] == null ? null : { key: k, sev: 3, tag: '일머리 SP 보고', title: title[k], text: '“' + e.what + '” 답장 보고', msg: '「' + title[k] + '」 “' + e.what + '” 답장 보고', html: root.TaskReport.html(e, k, true) };
    }).filter(Boolean);
  }
  function replyButtons(c) {
    var id = esc(c.mailId);
    return '<div class="tk-btns"><button type="button" class="btn btn-sm btn-primary" data-act="reply-yes" data-mail="' + id + '">맞음, 붙이고 요약 받기</button><button type="button" class="btn btn-sm btn-outline" data-act="reply-no" data-mail="' + id + '">아니요</button><button type="button" class="tk-link" data-act="file-open" data-item="mail:' + id + '" data-box="inbox">메일 보기</button></div>';
  }
  function itemsNow(rows) { var all = rows || rowsNow(); return reportItems(all).concat(replyItems(), todayItems(all, host().alerts(), host().today(), findings)); }
  /** 받은메일함이나 메일의 소속이 바뀌면 답장 후보와 '메일 받기' Event 를 다시 계산한다. 달라졌으면 true */
  function replies() {
    var H = host(), inbox = H && H.inbox ? H.inbox() : null; if (!root.TaskReplies || !inbox) return false;   // 받은메일함을 아직 읽지 못했으면 앞의 결과를 그대로 둔다
    useResolver();
    var open = {}; rowsNow().forEach(function (r) { if (!isOver(r)) open[r.key] = r.title; });
    // 새로 온 메일은 먼저 일머리 SP 가 과제에 맞춰 옮긴다(task-mailroute.js). 옮긴 메일은 아래 답장 후보에서 빠진다.
    var moved = 0;
    if (root.TaskMailRoute && root.TaskCard) {
      var tasks = rowsNow().filter(function (r) { return !isOver(r); }).map(function (r) { return { key: r.key, title: r.title, items: root.TaskCard.get(r.key).items }; });
      moved = root.TaskMailRoute.route(inbox, tasks);
    }
    var upd = root.TaskReplies.update(inbox, open);
    if (moved && root.NaviwebNotify) root.NaviwebNotify.refresh();
    return upd || moved > 0;
  }
  function badge() { var H = host(); if (H && H.badge) H.badge(itemsNow().length); }
  function chips(name, items, cur) {
    return items.map(function (x) { return '<button type="button" class="tk-chip' + (x[0] === cur ? ' on' : '') + '" aria-pressed="' + (x[0] === cur) + '" data-act="' + name + '" data-v="' + esc(x[0]) + '">' + esc(x[1]) + '</button>'; }).join('');
  }
  function select(name, label, items, cur) {
    return '<label class="tk-sel"><span>' + esc(label) + '</span><select data-sel="' + name + '">' + items.map(function (x) { return '<option value="' + esc(x[0]) + '"' + (x[0] === cur ? ' selected' : '') + '>' + esc(x[1]) + '</option>'; }).join('') + '</select></label>';
  }
  function tag(stage) { var c = { '진행 중': 'run', '개시 전': 'pre', '완료': 'done', '보류': 'hold' }[stage] || 'off'; return '<span class="tk-tag ' + c + '">' + esc(stage) + '</span>'; }
  var STATE = { run: ['진행 중', 'run'], done: ['완료', 'done'], unknown: ['상태 확인 못 함', 'off'] };
  function msOf(v) { var n = typeof v === 'number' ? v : Date.parse(String(v || '').replace(' ', 'T')); return isNaN(n) ? 0 : n; }
  function dayOf(ms) { return ms ? new Date(ms + 9 * 3600000).toISOString().slice(0, 10) : ''; }
  /** 한 Task 의 Event 를 진행 중·완료로 모은다. 진행 중이 먼저, 그다음 최근에 한 것.
      완료 = 기록된 Event(메일 보내기·받기), 작성 완료 서류, 보낸 메일, 직접 적은 기록. 진행 중 = 작성 중인 서류·메일 초안.
      서류 상태를 읽지 못했으면 진행 중이나 완료로 추측하지 않는다. */
  function activities(key, written) {
    var out = [], E = root.TaskEvents, L = links(), seen = {};
    (E ? E.forTask(key) : []).forEach(function (e) { if (e.item) seen[e.item] = 1; out.push({ from: 'event', state: 'done', name: E.TYPES[e.type] || e.type, what: e.what, at: e.at, date: dayOf(e.at), item: e.item }); });
    (L ? L.forTask(key) : []).forEach(function (x) {
      var kind = x.item.slice(0, x.item.indexOf(':')), id = x.item.slice(kind.length + 1), a = { from: 'item', what: x.label || '(제목 없음)', at: 0, date: '', item: x.item, box: x.box || '' };
      if (kind === 'doc') {
        var d = work && work.docs[id];
        a.name = '서류 작성'; a.state = d ? (d.done ? 'done' : 'run') : 'unknown'; if (d) a.at = msOf(d.at);
      } else if (kind === 'sdraft') { a.name = '메일 작성'; a.state = 'run'; a.at = x.at || 0; }
      else if (kind === 'ldraft') {
        if (work && !work.letters[id]) return;   // 보냈거나 지운 초안은 진행 중이 아니다
        a.name = '메일 작성'; a.state = work ? 'run' : 'unknown'; if (work) a.at = msOf(work.letters[id].at);
      } else if (kind === 'mail' && x.box === 'sent' && !seen[x.item]) { a.name = '메일 보내기'; a.state = 'done'; }
      else return;
      a.date = dayOf(a.at); out.push(a);
    });
    (written || []).forEach(function (w) { out.push({ from: 'written', state: 'done', name: '직접 적은 기록', what: w.text, at: msOf(w.date), date: w.date || '' }); });
    var order = { run: 0, done: 1, unknown: 2 };
    return out.sort(function (a, b) { return order[a.state] - order[b.state] || b.date.localeCompare(a.date) || b.at - a.at; });
  }
  function writtenOf(key) { var H = host(), p = key.indexOf('guide:') === 0 && H ? H.plans()[key.slice(6)] : null; return p ? logsOf(p.text) : []; }
  function stateTag(st) { return '<span class="tk-tag ' + STATE[st][1] + '">' + STATE[st][0] + '</span>'; }
  /** 목록의 Event 칸 — 개수가 아니라 무엇을 하고 있고 무엇을 했는지 보인다. */
  function linkText(key) {
    var list = activities(key, writtenOf(key));
    if (!list.length) return '—';
    return list.slice(0, 3).map(function (a) { return '<span class="tk-act" title="' + esc(a.what) + '">' + stateTag(a.state) + esc(a.name) + (a.date ? ' ' + esc(a.date.slice(5)) : '') + '</span>'; }).join('') +
      (list.length > 3 ? '<small>그 밖에 ' + (list.length - 3) + '건</small>' : '');
  }
  function needHtml(items) {
    var shown = view.more ? items : items.slice(0, 3);
    return '<section class="tk-sec tk-needbox" aria-label="확인 필요"><h3>확인 필요 <span class="tk-count">' + items.length + '</span></h3>' +
      (items.length ? '<ul class="tk-needs">' + shown.map(function (a) {
        return '<li class="' + (a.sev >= 3 ? 's3' : '') + '"><span class="tk-needtag">' + esc(a.tag) + '</span><div class="tk-needmsg">' + esc(a.text) + '<small>' + esc(a.title) + '</small>' + (a.reply ? replyButtons(a.reply) : '') + (a.html || '') + '</div><button type="button" class="btn btn-sm btn-outline" data-act="open" data-key="' + esc(a.key) + '">과제 열기</button></li>';
      }).join('') + '</ul>' + (items.length > 3 ? '<button type="button" class="tk-link" data-act="more">' + (view.more ? '접기' : '그 밖에 ' + (items.length - 3) + '건 더 보기') + '</button>' : '')
        : '<div class="tk-empty">기한이 임박하거나 지난 일이 없습니다.</div>') + '</section>';
  }
  function selectedKeys() { return Object.keys(view.sel).filter(function (k) { return view.sel[k]; }); }
  var FOOT = '<div class="tk-foot"><span class="tk-sub" data-notice="task-store">과제 기록의 원본은 이 브라우저에 있습니다.</span><button type="button" class="tk-link" data-notice-restore hidden>숨긴 안내 다시 보기</button></div>';
  function listHtml() {
    var today = host().today(), rows = rowsNow(), items = itemsNow(rows), need = items.length ? needHtml(items) : '';
    // 과제가 하나도 없으면 비워 둔다(거르기·표·확인 필요를 그리지 않는다)
    if (!rows.length) return defHtml() + '<div class="tk-none">진행 중인 과제가 없습니다.</div>' + ETC_CARD;
    var base = filterRows(rows, view.role, 'all'), shown = filterRows(rows, view.role, view.stage, view.q, searchRec);
    var n = function (st) { return filterRows(base, 'all', st).length; };
    var table = shown.length ? '<div class="tk-table' + (view.select ? ' selecting' : '') + '" role="table"><div class="tk-tr tk-th" role="row">' + (view.select ? '<span></span>' : '') + '<span>과제</span><span>상태</span><span>다음 할 일</span><span>기한</span><span>Event</span></div>' +
      shown.map(function (r) {
        var d = dday(r.due, today), sub = r.no + ' · ' + ROLE[r.role];
        var cells = '<span class="tk-name"><b>' + esc(r.title) + '</b><small>' + esc(sub) + '</small></span><span>' + tag(r.stage) + (r.stageNote ? '<small>' + esc(r.stageNote) + '</small>' : '') + '</span><span' + (r.need ? ' class="tk-need"' : '') + '>' + esc(r.next || r.need || '—') + '</span><span class="tk-due ' + d.cls + '">' + (r.due ? esc(r.due.slice(5)) + '<small>' + esc(d.text) + '</small>' : '—') + '</span><span class="tk-links">' + linkText(r.key) + '</span>';
        if (!view.select) return '<button type="button" class="tk-tr" role="row" data-act="open" data-key="' + esc(r.key) + '">' + cells + '</button>';
        var can = r.source !== 'case';
        return '<label class="tk-tr" role="row"><span><input type="checkbox" data-act="pick" data-key="' + esc(r.key) + '"' + (view.sel[r.key] ? ' checked' : '') + (can ? '' : ' disabled title="상대와의 기록이 있는 업무는 지울 수 없습니다. 과제를 열어 종료·보관하세요."') + ' aria-label="' + esc(r.title) + ' 선택"></span>' + cells + '</label>';
      }).join('') + '</div>'
      : '<div class="tk-none">' + (view.stage === 'open' && !view.q && view.role === 'all' ? '진행 중인 과제가 없습니다.' : '이 조건에 맞는 과제가 없습니다.') + '</div>';
    var nsel = selectedKeys().length;
    return defHtml() + need +
      '<section class="tk-sec"><div class="tk-filters"><div role="group" aria-label="상태">' + chips('stage', [['open', '미완료 ' + n('open')]].concat(STAGES.map(function (s) { return [s, s + ' ' + n(s)]; })), view.stage) + '</div>' +
        '<div class="tk-fsel">' + select('role', '역할', [['all', '전체'], ['solo', '자체 진행'], ['provider', '맡은 일'], ['consumer', '맡긴 일']], view.role) +
        '<button type="button" class="tk-chip' + (view.select ? ' on' : '') + '" aria-pressed="' + view.select + '" data-act="select">선택</button></div></div>' +
        (view.select ? '<div class="tk-bulk"><button type="button" class="tk-link" data-act="pick-all">보이는 과제 모두 선택</button><span>' + nsel + '개 선택</span><button type="button" class="btn btn-sm btn-outline" data-act="del-sel"' + (nsel ? '' : ' disabled') + '>선택한 과제 삭제</button><span class="tk-sub">업무(상대와의 기록)는 지울 수 없습니다.</span></div>' : '') +
        table + '</section>' + ETC_CARD + FOOT;
  }
  function sideCard(title, inner) { return '<section class="tk-card2"><h4>' + esc(title) + '</h4>' + inner + '</section>'; }
  function tabsHtml(list) {
    return '<div class="cs-modes tk-dtabs" role="tablist">' + list.map(function (x) { return '<button type="button" role="tab" class="cs-mode' + (x[0] === view.tab ? ' on' : '') + '" aria-selected="' + (x[0] === view.tab) + '" data-act="tab" data-v="' + x[0] + '">' + x[1] + '</button>'; }).join('') + '</div>';
  }
  var DTABS = [['todo', '할 일·계획'], ['log', 'Event'], ['mail', '메일'], ['docs', '서류'], ['card', '식별 카드']];
  function eventsHtml(key, written) {
    var ask = (root.TaskReplies ? root.TaskReplies.candidates(key) : []).map(function (c) { return '<div class="tk-reply"><span class="tk-tag hold">답장 확인</span><p>' + esc(replyText(c)) + '</p>' + replyButtons(c) + '</div>'; }).join('');
    // 진행 중(과 상태를 모르는) 작성은 위에, 완료한 서류·보낸 메일은 날짜순 목록에 넣는다.
    var items = activities(key, []).filter(function (a) { return a.from === 'item'; });
    function row(a) {
      return '<span class="tk-fname">' + stateTag(a.state) + ' ' + esc(a.name) + ' · ' + esc(a.what) + (a.date && a.state !== 'done' ? '<small>마지막 저장 ' + esc(a.date) + '</small>' : '') + '</span><button type="button" class="tk-link" data-act="file-open" data-item="' + esc(a.item) + '" data-box="' + esc(a.box) + '">열기 →</button>';
    }
    var open = items.filter(function (a) { return a.state !== 'done'; });
    var doneRows = items.filter(function (a) { return a.state === 'done'; }).map(function (a) { return { date: a.date, at: a.at, html: '<li><time>' + esc(a.date || '날짜 없음') + '</time><div class="tk-actrow">' + row(a) + '</div></li>' }; });
    return reportBoxes(key) + ask + (open.length ? '<ul class="tk-files tk-prog" aria-label="진행 중인 Event">' + open.map(function (a) { return '<li>' + row(a) + '</li>'; }).join('') + '</ul>' : '') +
      (root.TaskEvents ? root.TaskEvents.listHtml(key, written, doneRows, open.length > 0) : '<div class="tk-source bad">Event를 불러오지 못했습니다. 새로 고쳐 주세요.</div>');
  }
  function defHtml() { return root.TaskEvents ? root.TaskEvents.DEF : ''; }
  function cardHtml(key) { return root.TaskCard ? root.TaskCard.html(key) : '<div class="tk-source bad">식별 카드를 불러오지 못했습니다. 새로 고쳐 주세요.</div>'; }
  /** 과제에 속한 메일 또는 서류 — 메일 탭·서류 탭이 따로 쓴다(which = 'mail' | 'docs', 없으면 둘 다). 업무(Case) 상세(case-ui.js)도 같은 것을 쓴다. */
  function filesHtml(key, which) {
    var L = links(), list = (L ? L.forTask(key) : []).filter(function (x) { var d = x.item.indexOf('doc:') === 0; return which === 'docs' ? d : which === 'mail' ? !d : true; });
    return (list.length ? '<ul class="tk-files">' + list.map(function (x) {
      var isDoc = x.item.indexOf('doc:') === 0;
      return '<li><span class="tk-tag off">' + (isDoc ? '서류' : x.item.indexOf('sdraft:') === 0 ? '임시 메일' : '메일') + '</span><span class="tk-fname">' + esc(x.label || '(제목 없음)') + '</span><button type="button" class="tk-link" data-act="file-open" data-item="' + esc(x.item) + '" data-box="' + esc(x.box || '') + '">목록에서 보기</button><button type="button" class="tk-link" data-act="unlink" data-item="' + esc(x.item) + '">기타로 옮기기</button></li>';
    }).join('') + '</ul>' : '<div class="tk-empty">' + (which === 'docs' ? '이 과제에 속한 서류가 없습니다. 위 “＋ 새 서류”로 만들면 이 과제에 속합니다. 이미 있는 서류는 서류 탭에서 “기타”를 눌러 옮깁니다.' : which === 'mail' ? '이 과제에 속한 메일이 없습니다. 위 “＋ 새 메일”로 쓰면 이 과제에 속합니다. 이미 있는 메일은 메일 탭에서 “기타”를 눌러 옮깁니다.' : '이 과제에 속한 메일·서류가 없습니다. 새 메일·서류는 위 단추로 만들면 이 과제에 속합니다. 이미 있는 것은 메일 탭·서류 탭에서 “기타”를 눌러 옮깁니다.') + '</div>') +
      '<div class="tk-sub" data-notice="task-links-local">소속 기록은 이 기기(브라우저)에만 저장됩니다.</div>';
  }
  function todoForm(kd) { return '<div class="tk-add tk-todoadd"><input id="tk-todo" maxlength="120" aria-label="새 할 일" placeholder="새 할 일(예: ' + esc(kd.profile.todos[0] || '보정서 초안 작성') + ')"><input id="tk-todo-due" type="date" aria-label="기한(선택)"><button type="button" class="btn btn-sm btn-primary" data-act="add-todo">＋ 할 일 추가</button></div>'; }
var GENERAL_KIND = { label: '일반', auto: false, profile: { ids: null, todos: [], events: [], docs: [], who: '누구와', stages: [], results: [] } };
/** 과제의 종류(task-kinds.js): 식별 카드에 고른 종류, 없으면 제목·종류·목적으로 추정. 탭 안의 내용이 이 종류에 맞춰 바뀐다. */
function kindOf(key) {
var K = root.TaskKinds; if (!K) return GENERAL_KIND;
var H = host(), p = key.indexOf('guide:') === 0 && H ? H.plans()[key.slice(6)] : null, c = root.TaskCard ? root.TaskCard.get(key) : null;
return K.resolve(c && c.type, [titleOf(key), p ? field(p.text, '종류') : '', p ? field(p.text, '목적') : ''].join(' '));
}
/** 계획·결과 탭 위: 이 종류의 진행 단계와 결과 선택지(안내) */
function kindInfoHtml(key) {
var kd = kindOf(key), P = kd.profile; if (!P.stages.length && !P.results.length) return '';
return '<div class="tk-kindinfo"><div><span class="tk-k">진행 단계</span>' + esc(P.stages.join(' → ')) + '</div><div><span class="tk-k">결과</span>' + esc(P.results.join(' · ')) + '</div><div class="tk-sub">' + esc(kd.label) + ' 과제의 일반적인 단계와 결과입니다. 실제 절차와 다를 수 있으며, 종류는 식별 카드 탭에서 바꿀 수 있습니다.</div></div>';
}
function chipRow(title, list, attrs) {
return list.length ? '<div class="tk-hints"><span class="tk-k">' + esc(title) + '</span>' + list.map(function (v) { return '<button type="button" class="tk-hint-chip" ' + attrs(v) + '>' + esc(v) + '</button>'; }).join('') + '</div>' : '';
}
/** 새로 만들기 하위 메뉴 — 모든 탭 아래에 둔다. 새 메일·새 서류는 이 과제에 자동으로 속하고(H.newMail·H.newDoc 가 과제 키를 받는다), 나머지는 탭에 맞는 새 항목이다.
그 아래 추천 줄은 과제 종류(kindOf)에 맞는 내용이다: 할 일 탭 = 추천 할 일, Event 탭 = 흔한 Event, 서류 탭 = 흔히 쓰는 서류. 메일 탭에는 새 메일만, 서류 탭에는 새 서류만 두고 나머지 탭에는 둘 다 둔다.
kind: 'guide'(계획서 과제) · 'case'(업무) · 'done'(끝난 과제 — 새 할 일·새 기한은 없다). 업무 상세(case-ui.js)도 쓴다. */
function subbarHtml(key, tab, kind) {
var P = kindOf(key).profile, k = esc(key);
var b = function (act, label) { return '<button type="button" class="tk-sub-btn" data-act="' + act + '" data-key="' + k + '">＋ ' + label + '</button>'; };
var own = tab === 'todo' ? (kind === 'done' ? '' : kind === 'case' ? b('dl-open', '새 기한') : b('todo-new', '새 할 일')) : tab === 'log' ? b('log-new', '직접 한 일 적기') : tab === 'card' ? b('card-new', '식별 값') : '';
var hints = tab === 'todo' && kind !== 'done' ? chipRow('추천 할 일', P.todos, function (v) { return 'data-act="tpl" data-target="todo" data-v="' + esc(v) + '"'; })
: tab === 'log' ? chipRow('이 종류에서 흔한 Event', P.events, function (v) { return 'data-act="tpl" data-target="log" data-v="' + esc(v) + '"'; })
: tab === 'docs' ? chipRow('흔히 쓰는 서류', P.docs, function (v) { return 'data-act="doc-new" data-key="' + k + '" data-name="' + esc(v) + '"'; }) : '';
return '<div class="tk-subbar" role="toolbar" aria-label="이 과제에 새로 만들기">' + own + (tab === 'docs' ? '' : b('mail-new', '새 메일')) + (tab === 'mail' ? '' : b('doc-new', '새 서류')) + '</div>' + hints +
'<div class="tk-sub" data-notice="task-new-auto">여기서 만든 ' + (tab === 'mail' ? '메일은' : tab === 'docs' ? '서류는' : '메일·서류는') + ' 이 과제에 자동으로 속합니다.</div>';
}
/** 하위 메뉴의 "새 항목" 단추: 해당 입력칸으로 옮겨 간다(기한은 드롭다운을 연다). 처리했으면 true */
function onSubAct(t) {
var act = t.getAttribute('data-act'), d = root.document, q = function (s) { return d && d.querySelector(s); }, el = null;
if (act === 'todo-new') el = q('#tk-todo');
else if (act === 'log-new') el = q('#tk-log') || q('#cs-note');
else if (act === 'card-new') el = q('.tk-card-edit [data-cardf="kind"]');
else if (act === 'dl-open') { setDue(true); el = q('.tk-duepanel input'); }
else if (act === 'tpl') { el = t.getAttribute('data-target') === 'log' ? (q('#tk-log') || q('#cs-note')) : (q('#tk-todo') || (setDue(true), q('#cs-dl-label'))); if (el) el.value = t.getAttribute('data-v'); }
else return false;
if (el) { if (el.scrollIntoView) el.scrollIntoView({ block: 'center' }); el.focus(); }
return true;
}
/** 기한 드롭다운 — 과제 머리 오른쪽 위. 열림 상태는 다시 그려도 유지한다. */
function setDue(on) {
dueOpen = !!on; var d = root.document; if (!d) return;
var p = d.querySelector('.tk-duepanel'), b = d.querySelector('.tk-duebtn');
if (p) p.hidden = !dueOpen; if (b) b.setAttribute('aria-expanded', String(dueOpen));
}
function dueMenuHtml(summary, inner) {
return '<div class="tk-duewrap"><button type="button" class="btn btn-sm btn-outline tk-duebtn" data-act="due-toggle" aria-haspopup="true" aria-expanded="' + dueOpen + '">기한' + (summary ? ' · ' + esc(summary) : '') + ' ▾</button>' +
'<div class="tk-duepanel" role="region" aria-label="기한"' + (dueOpen ? '' : ' hidden') + '>' + inner + '</div></div>';
}
/** 계획서 과제의 기한: 기한이 있는 남은 할 일을 날짜순으로 보여 주고, 새 기한은 기한이 붙은 할 일로 더한다. */
function dueMenu(r, p, today) {
var td = todosOf(p.text).filter(function (t) { return !t.done && t.due; }).sort(function (a, b) { return a.due.localeCompare(b.due); });
var list = td.length ? '<ul class="tk-duelist">' + td.map(function (t) { var x = dday(t.due, today); return '<li><span>' + esc(t.name) + '</span><small class="tk-due ' + x.cls + '">' + esc(t.due) + ' · ' + esc(x.text) + '</small></li>'; }).join('') + '</ul>' : '<div class="tk-empty">정해진 기한이 없습니다.</div>';
var form = isOver(r) ? '' : '<div class="tk-dlform"><input id="tk-dl-label" maxlength="24" aria-label="무엇의 기한" placeholder="무엇의 기한(예: 보정서 제출)"><input id="tk-dl-due" type="date" aria-label="기한 날짜"><button type="button" class="btn btn-sm btn-primary" data-act="dl-add">기한 추가</button></div><div class="tk-cardmsg" id="tk-dl-msg" role="alert"></div>';
return dueMenuHtml(r.due ? dday(r.due, today).text : '', '<div class="tk-sub">기한은 할 일로 기록되며, 임박하면 “확인 필요”에 나타납니다.</div>' + list + form);
}
/** 과제 머리 오른쪽 위 단추 줄: 기한 드롭다운과 과제 종류 목록(오른쪽에서 밀려 나오는 패널, task-kinds.js) */
function hdrToolsHtml(key, due) {
return '<div class="tk-hdrbtns">' + due + '<button type="button" class="btn btn-sm btn-outline tk-kindbtn" data-act="kinds-open" data-cur="' + esc(kindOf(key).label) + '" aria-haspopup="dialog">과제 종류 ▸</button></div>';
}
function frame(r, tagsExtra, sub, actions, more, tabs, body, due, tab, key, kind) {
return '<button type="button" class="tk-link" data-act="back">← 과제 목록</button>' +
'<div class="tk-dhead">' + hdrToolsHtml(key, due) + '<div class="tk-chips">' + tag(r.stage) + '<span class="tk-tag off">' + ROLE[r.role] + '</span>' + (r.stageNote ? '<span class="tk-tag off">' + esc(r.stageNote) + '</span>' : '') + tagsExtra + '</div><h2>' + esc(r.title) + '</h2><div class="tk-sub">' + esc(sub) + '</div>' +
'<div class="tk-btns tk-actions">' + actions + '<details class="tk-more"><summary aria-label="더보기">⋮</summary><div>' + more + '</div></details></div></div>' +
'<div class="tk-detail"><div class="tk-main">' + tabsHtml(tabs) + subbarHtml(key, tab, kind) + '<div class="tk-body">' + body + '</div></div></div>';
}

  /** "## 절 이름" 아래 줄들: { 이름: [줄…] } (빈 줄 제외) */
  function sectionsOf(text) {
    var out = {}, cur = null;
    String(text || '').replace(/\r/g, '').split('\n').forEach(function (l) {
      var h = /^\s*##\s*(.*)$/.exec(l); if (h) { cur = h[1].trim(); out[cur] = out[cur] || []; return; }
      if (cur && l.trim()) out[cur].push(l);
    });
    return out;
  }
  /** "## 수단" 한 줄: "- 이름 — 상태 · 기준일 YYYY-MM-DD · 근거" → {name, state, note} */
  function meansOf(lines) {
    return (lines || []).map(function (l) {
      var m = /^\s*[-*]\s+(.*)$/.exec(l); if (!m) return null;
      var a = m[1].split(/\s+[—–-]\s+/), name = a[0].trim(), rest = a.slice(1).join(' — '), st = (/^(검토|진행|제출|막힘|탈락|제외)/.exec(rest.trim()) || [])[1] || '';
      return name ? { name: name, state: st, note: rest.replace(/^(검토|진행|제출|막힘|탈락|제외)\s*[·,]?\s*/, '').trim() } : null;
    }).filter(Boolean);
  }
  /** 구글 플레이 콘솔 대시보드 모양의 계획서(2026-12-07, 주피터 지시): 큰 제목 · 구역 제목 · 그림 + 제목·설명·진행 막대("N / M 완료" 접기) + 세로선으로 이어진 단계 목록 */
  var PD_ART = [
    '<svg viewBox="0 0 120 100" aria-hidden="true"><rect x="8" y="58" width="44" height="34" fill="#cfd8e3"/><path d="M8 92 30 52 52 92z" fill="#b8c6d6"/><circle cx="82" cy="70" r="22" fill="#9fb0c2"/><rect x="62" y="12" width="14" height="14" fill="#34a853"/><rect x="100" y="38" width="14" height="14" fill="#4285f4"/><rect x="4" y="34" width="14" height="14" fill="#fbbc04"/><circle cx="38" cy="38" r="8" fill="#9fb0c2"/><circle cx="62" cy="40" r="8" fill="#cfd8e3"/><circle cx="86" cy="38" r="8" fill="#9fb0c2"/></svg>',
    '<svg viewBox="0 0 120 100" aria-hidden="true"><path d="M6 40 60 14l54 26z" fill="#cfd8e3"/><rect x="14" y="40" width="92" height="52" fill="#e4eaf1"/><rect x="26" y="52" width="22" height="40" rx="11" fill="#4285f4"/><rect x="60" y="52" width="16" height="16" fill="#b8c6d6"/><rect x="84" y="52" width="16" height="16" fill="#b8c6d6"/><circle cx="92" cy="26" r="7" fill="#fbbc04"/></svg>',
    '<svg viewBox="0 0 120 100" aria-hidden="true"><circle cx="60" cy="50" r="34" fill="#e4eaf1"/><path d="M60 16a34 34 0 0 1 0 68z" fill="#cfd8e3"/><rect x="50" y="30" width="20" height="40" rx="4" fill="#fff" stroke="#9fb0c2" stroke-width="3"/><circle cx="60" cy="40" r="4" fill="#ea4335"/><rect x="54" y="50" width="12" height="3" fill="#9fb0c2"/><rect x="54" y="58" width="12" height="3" fill="#9fb0c2"/></svg>'
  ];
  var PD_STATE = { '검토': ['', '검토 중'], '진행': ['half', '진행 중'], '제출': ['done', '제출함'], '막힘': ['bad', '막힘'], '탈락': ['bad', '탈락'], '제외': ['off', '제외'] };
  function pdStep(mark, cls, inner, tail) { return '<li class="pd-step ' + cls + '"><span class="pd-mk ' + mark + '" aria-hidden="true"></span><div class="pd-lb">' + inner + '</div>' + (tail || '') + '</li>'; }
  function pdCard(art, title, desc, done, total, steps, open, countText) {
    var pct = total ? Math.round(done / total * 100) : 0;
    return '<div class="pd-card"><div class="pd-art">' + PD_ART[art % PD_ART.length] + '</div><div class="pd-main"><h4>' + esc(title) + '</h4><p>' + esc(desc) + '</p>' +
      '<details class="pd-det"' + (open ? ' open' : '') + '><summary><span class="pd-bar" role="progressbar" aria-valuemin="0" aria-valuemax="' + total + '" aria-valuenow="' + done + '"><i style="width:' + pct + '%"></i></span><span class="pd-cnt">' + (countText || total + '개 중 ' + done + '개 완료') + '<b aria-hidden="true"></b></span></summary>' +
      '<ol class="pd-steps">' + steps + '</ol></details></div></div>';
  }
  function planDashHtml(p, today, over) {
    var t = p.text, sec = sectionsOf(t), todos = todosOf(t), means = meansOf(sec['수단']), risks = (sec['위험'] || []).map(function (l) { return l.replace(/^\s*[-*]\s*/, '').trim(); }).filter(Boolean), logs = logsOf(t).slice(0, 5);
    var purpose = field(t, '목적'), crit = field(t, '성공 기준'), dl = field(t, '마감'), st = field(t, '상태'), verdict = field(t, '판정');
    // ① 할 일 — 기한 있는 일을 앞에, 끝낸 일은 줄을 긋는다
    var dated = todos.filter(function (x) { return !x.done && x.due; }).sort(function (a, b) { return a.due.localeCompare(b.due) || a.line - b.line; });
    var other = todos.filter(function (x) { return !x.done && !x.due; }), fin = todos.filter(function (x) { return x.done; });
    function todoStep(x) {
      var d = x.due ? dday(x.due, today) : null, tail = d ? (x.done ? '<small class="pd-due">' + esc(x.due) + '</small>' : '<small class="pd-due ' + d.cls + '">' + esc(x.due) + ' · ' + esc(d.text) + '</small>') : '';
      return pdStep(x.done ? 'done' : '', x.done ? 'is-done' : '', over ? '<span>' + esc(x.name) + '</span>' : '<button type="button" class="pd-go" data-act="todo" data-line="' + x.line + '" aria-label="' + esc(x.name) + (x.done ? ' — 완료함, 누르면 되돌림' : ' — 누르면 완료로 표시') + '">' + esc(x.name) + '<em aria-hidden="true">›</em></button>', tail);
    }
    var steps = '';
    if (dated.length) steps += '<li class="pd-grp">기한이 정해진 일</li>' + dated.map(todoStep).join('');
    if (other.length) steps += '<li class="pd-grp">그 밖의 할 일</li>' + other.map(todoStep).join('');
    if (fin.length) steps += '<li class="pd-grp">끝낸 일</li>' + fin.map(todoStep).join('');
    if (!todos.length) steps = pdStep('', '', '<span class="pd-none">할 일이 아직 없습니다. “할 일” 탭에서 추가하거나 일머리 SP와 이어 하면 정해 드립니다.</span>');
    var s1 = pdCard(0, over ? '끝난 과제의 할 일' : '지금 시작하기', crit ? '성공 기준 — ' + crit : '이 과제를 끝내려면 아래 할 일을 하나씩 마칩니다.', fin.length, todos.length, steps, true);
    // ② 수단 — 제출까지 간 수단이 완료
    var msteps = means.length ? means.map(function (m) { var s = PD_STATE[m.state] || ['', m.state || '검토 중']; return pdStep(s[0] === 'half' ? 'half' : s[0], s[0] === 'done' ? 'is-done' : '', '<span>' + esc(m.name) + '</span>' + (m.note ? '<small class="pd-note">' + esc(m.note) + '</small>' : ''), '<small class="pd-st ' + s[0] + '">' + esc(s[1]) + '</small>'); }).join('') : pdStep('', '', '<span class="pd-none">정리된 수단이 아직 없습니다.</span>');
    var s2 = pdCard(1, '수단 준비', '목적을 이룰 수 있는 길과, 각 길이 어디까지 왔는지입니다.', means.filter(function (m) { return m.state === '제출'; }).length, means.length, msteps, means.length > 0);
    // ③ 위험과 기록
    var rsteps = risks.length ? risks.map(function (r) { return pdStep('warn', '', '<span>' + esc(r) + '</span>'); }).join('') : pdStep('done', '', '<span class="pd-none">적어 둔 위험이 없습니다.</span>');
    var s3 = pdCard(2, '위험 확인', '막히기 쉬운 곳입니다. 해결하면 계획서에서 지웁니다.', 0, risks.length, rsteps, risks.length > 0, risks.length ? '확인할 위험 ' + risks.length + '건' : '위험 없음');
    var lg = logs.length ? '<section class="pd-sec"><h3 class="pd-h">최근 기록</h3><ol class="pd-steps pd-log">' + logs.map(function (l) { return pdStep('', '', '<span>' + esc(l.text) + '</span>', l.date ? '<small class="pd-due">' + esc(l.date) + '</small>' : ''); }).join('') + '</ol></section>' : '';
    var meta = [['종류', field(t, '종류')], ['상태', st], ['마감', dl], ['성공 기준', crit], ['판정', verdict]].filter(function (x) { return x[1]; });
    return '<div class="pd"><h3 class="pd-title">계획서</h3><p class="pd-lead">' + esc(purpose || p.title || '') + ' <details class="pd-more"><summary>자세히 보기</summary><dl>' + meta.map(function (x) { return '<dt>' + esc(x[0]) + '</dt><dd>' + esc(x[1]) + '</dd>'; }).join('') + '</dl></details></p><hr class="pd-hr">' +
      '<section class="pd-sec"><h3 class="pd-h">' + (over ? '결과' : '진행 상황') + '</h3>' + s1 + '</section><hr class="pd-hr"><section class="pd-sec"><h3 class="pd-h">계획 세우기</h3>' + s2 + s3 + '</section>' + (lg ? '<hr class="pd-hr">' + lg : '') + '</div>';
  }
  function guideComposer() { return '<div class="tk-add tk-guideadd"><input id="tk-guide" maxlength="500" aria-label="할 일 입력" placeholder="할 일을 적으면 일머리 SP가 계획서로 정리합니다 (예: 기한 확인 항목 추가)"><button type="button" class="btn btn-sm btn-primary" data-act="guide-send">일머리 SP에 보내기</button></div>'; }
  function detailHtml(p) {
    var r = rowsNow().filter(function (x) { return x.key === 'guide:' + p.id; })[0] || guideRow(p), today = host().today(), body = '', kd = kindOf('guide:' + p.id);
    if (view.tab === 'plan') view.tab = 'todo';   // 계획·결과 탭은 할 일 탭에 합쳐졌다
    if (view.tab === 'log') {
      body = eventsHtml(r.key, logsOf(p.text)) +
        '<h4>직접 한 일 적기</h4>' +'<div class="tk-add"><input id="tk-log" maxlength="300" aria-label="기록 내용" placeholder="예: ' + esc(kd.profile.events[0] || '보정서 초안을 작성함') + '"><button type="button" class="btn btn-sm btn-primary" data-act="add-log">＋ 오늘 날짜로 기록</button></div>';
    } else if (view.tab === 'mail' || view.tab === 'docs') body = filesHtml(r.key, view.tab);
    else if (view.tab === 'card') body = cardHtml(r.key);
    else {
      var td = todosOf(p.text), hasPlan = !!String(p.text || '').trim();
      body = (r.need ? '<div class="tk-source bad">' + esc(r.need) + '</div>' : '') + (isOver(r) ? '' : guideComposer()) + (hasPlan ? kindInfoHtml(r.key) + (field(p.text, '판정') ? '<div class="tk-result"><b>결과: ' + esc(field(p.text, '판정')) + '</b></div>' : '') + planDashHtml(p, today, isOver(r)) + '<details class="pd-raw"><summary>계획서 원문</summary><pre class="tk-plan">' + esc(p.text) + '</pre></details>' : '') + (hasPlan ? '' : (td.length ? '<ul class="tk-todos">' + td.map(function (t) { var x = dday(t.due, today); return '<li><label><input type="checkbox" data-act="todo" data-line="' + t.line + '"' + (t.done ? ' checked' : '') + '><span class="' + (t.done ? 'did' : '') + '">' + esc(t.name) + '</span></label>' + (t.due ? '<small class="tk-due ' + (t.done ? '' : x.cls) + '">' + esc(t.due) + (t.done ? '' : ' · ' + esc(x.text)) + '</small>' : '') + '</li>'; }).join('') + '</ul>' : '<div class="tk-empty">할 일이 아직 없습니다. 위 입력창에 적거나 “일머리 SP와 이어 하기”에서 정할 수 있습니다.</div>') + (isOver(r) ? '' : todoForm(kd)));
    }
    var hold = r.stage === '보류' ? '<button type="button" class="btn btn-sm btn-outline" data-act="resume">다시 진행</button>' : isOver(r) ? '' : '<button type="button" class="btn btn-sm btn-outline" data-act="hold">보류</button>';
    var kind = field(p.text, '종류');   // 종류는 일머리 SP 가 계획서에 적는다(사용자가 고르지 않는다)
    return frame(r, kd.label !== '일반' ? '<span class="tk-tag off">' + esc(kd.label) + '</span>' : kind ? '<span class="tk-tag off">' + esc(kind) + '</span>' : '', '식별 코드 ' + r.no + (field(p.text, '목적') ? ' · 목적: ' + field(p.text, '목적') : ''),
      '<button type="button" class="btn btn-sm btn-primary" data-act="talk">일머리 SP와 이어 하기</button>' + hold,
      '<button type="button" data-act="del">과제 삭제</button>', DTABS, body,
      dueMenu(r, p, today), view.tab, r.key, isOver(r) ? 'done' : 'guide');
  }
  /** 기본 과제 '기타': 계획서·기한·성패 판정이 없고 지우거나 끝낼 수 없다. */
  function etcHtml() {
    var L = links(), list = L ? L.forTask('etc') : [];
    return '<button type="button" class="tk-link" data-act="back">← 과제 목록</button>' +
      '<div class="tk-dhead"><h2>기타</h2><div class="tk-sub" data-notice="etc-desc">어느 과제인지 정하지 않은 메일·서류가 속하는 기본 과제입니다. 지우거나 끝낼 수 없습니다.</div>' +
      '<div class="tk-btns tk-actions"><button type="button" class="btn btn-sm btn-primary" data-act="etc-mail">메일 탭에서 보기</button><button type="button" class="btn btn-sm btn-outline" data-act="etc-docs">서류 탭에서 보기</button></div></div>' +
      '<div class="tk-body"><h4>Event</h4>' + eventsHtml('etc', []) + '<h4>기타로 지정했거나 옮긴 자료</h4>' + (list.length ? '<ul class="tk-files">' + list.map(function (x) {
        var isDoc = x.item.indexOf('doc:') === 0;
        return '<li><span class="tk-tag off">' + (isDoc ? '서류' : x.item.indexOf('mail:') === 0 ? '메일' : '임시 메일') + '</span><span class="tk-fname">' + esc(x.label || '(제목 없음)') + '</span><button type="button" class="tk-link" data-act="file-open" data-item="' + esc(x.item) + '" data-box="' + esc(x.box || '') + '">목록에서 보기</button>' + (root.Hub ? root.Hub.linkButton(x.item, x.kind, x.label, x.box) : '') + '</li>';
      }).join('') + '</ul>' : '<div class="tk-empty">따로 옮긴 자료가 없습니다.</div>') +
      '<div class="tk-sub" data-notice="etc-others">따로 지정한 적이 없는 메일·서류도 기타에 속합니다. 그것들은 메일 탭과 서류 탭에서 “기타”로 걸러 볼 수 있습니다.</div></div>';
  }
  // NaviHist 는 desktop.html 아래쪽에서 정의된다 — 주소(#tasks)로 바로 열면 첫 화면을 그릴 때는 아직 없으므로, 생긴 뒤에 한 번 등록한다.
  function hist() {
    var N = root.NaviHist; if (!N || histOn === N) return N;
    histOn = N; N.on('tasks', 'tasks', function (sub) { view.open = sub || null; view.tab = 'todo'; paint(); });
    return N;
  }
  function paint() {
    var el = box(); if (!el || !host()) return;
    hist(); useResolver();
    var html = null, key = view.open || '';
    if (key === 'etc') html = etcHtml();
    else if (key.indexOf('guide:') === 0) { var p = host().plans()[key.slice(6)]; if (p) html = detailHtml(p); else view.open = null; }
    el.innerHTML = html == null ? (root.TaskSync ? root.TaskSync.barHtml() : '') + listHtml() : html;
    if (host().painted) host().painted(!!view.open);
  }
  /** 업무(Case)·비서 알림을 다시 읽고 화면과 왼쪽 메뉴 숫자를 맞춘다. */
  function sync(force) {
    if (!host()) return Promise.resolve();
    var my = ++seq, failed = false;
    function step() { if (my !== seq) return; replies(); badge(); var el = box(); if (el && el.closest && el.closest('.tab-panel.active') === null) return; if (!typing()) paint(); }
    var a = loadCases().then(function (list) { cases = list || []; }).catch(function () { failed = true; }).then(loadNotes).then(function (n) { findings = n || []; step(); });
    // 서류·초안의 진행 상태는 따로 읽는다(금고 연결이 늦어도 목록은 먼저 보인다).
    var H = host();
    if (H && H.work) Promise.resolve().then(function () { return H.work(); }).then(function (w) { work = w; }, function () { work = null; }).then(step);
    return a.then(function () {
      if (failed && my === seq) { var e = box(); if (e && !view.open) e.insertAdjacentHTML('beforeend', '<div class="tk-source bad" role="alert">업무 기록을 읽지 못했습니다. 목록에는 업무(맡은 일·맡긴 일)가 빠져 있습니다.</div>'); }
    });
  }
  /** 화면에 들어올 때. 계획서 과제는 바로 그리고, 업무는 읽는 대로 다시 그린다. */
  function render() {
    var el = box(); if (!el || !host()) return Promise.resolve();
    bind(el); paint();
    return sync(false);
  }
  function typing() { var a = root.document && root.document.activeElement; return !!(a && /^(tk-log|tk-todo|tk-dl-label)$/.test(a.id) && a.value) || !!(root.TaskCard && root.TaskCard.typing()); }
  /** 다른 곳(동기화 등)에서 기록이 바뀌었을 때: 이 화면이 열려 있고 입력 중이 아니면 다시 그린다. */
  function refresh() { var el = box(); badge(); if (el && el.closest('.tab-panel.active') && !typing()) paint(); }
  /** 왼쪽 메뉴 "일머리"를 누르면 항상 목록부터 */
  function home() { view.open = null; view.select = false; view.sel = {}; }
  function search(q) { view.q = q || ''; if (view.open && q && (q.text || q.from || q.to)) view.open = null; paint(); }
  function rows() { useResolver(); return host() ? rowsNow() : []; }
  function titleOf(key) { if (key === 'etc') return '기타'; var r = rows().filter(function (x) { return x.key === key; })[0]; return r ? r.title : ''; }
  /** 지금 상세를 열어 둔 과제(새로 만든 메일·서류를 자동으로 연결할 때 쓴다) */
  function currentKey() { var el = box(); return el && el.closest && el.closest('.tab-panel.active') && view.open ? view.open : null; }
  function openKey(key) {
dueOpen = false;
    if (key.indexOf('case:') === 0) {
      var id = key.slice(5), c = cases.filter(function (x) { return x.case_id === id; })[0]; if (!c) return false;
      root.CaseUI.openFrom(c.mode === 'solo' ? 'casesolo' : c.my_side === 'provider' ? 'caseprov' : 'casecons', id);
      return true;
    }
    view.open = key; view.tab = 'todo'; view.select = false; view.sel = {}; paint();
    if (hist()) hist().push('tasks', view.open);
    if (root.scrollTo) root.scrollTo(0, 0);
    return true;
  }
  function save(p, text) { host().save(p.id, text); paint(); }
  /** 계획서 과제를 지운다. 그 과제의 메일·서류는 남고 기타로 옮겨진다. */
  function removeKeys(keys) {
    var H = host();
    keys.forEach(function (k) { if (k.indexOf('guide:') === 0) { H.remove(k.slice(6)); if (links()) links().dropTask(k); } });
    return Promise.resolve();
  }
  function onClick(ev) {
    var t = ev.target.closest('[data-act]'); if (!t) return;
    var act = t.getAttribute('data-act'), v = t.getAttribute('data-v'), H = host(), key = view.open || '';
    var p = key.indexOf('guide:') === 0 ? H.plans()[key.slice(6)] : null;
    if (act === 'stage') { view.stage = v; view.sel = {}; paint(); }
    else if (act === 'open') openKey(t.getAttribute('data-key'));
    else if (act === 'more') { view.more = !view.more; paint(); }
    else if (act === 'select') { view.select = !view.select; view.sel = {}; paint(); }
    else if (act === 'pick') { view.sel[t.getAttribute('data-key')] = t.checked; paint(); }
    else if (act === 'pick-all') { filterRows(rowsNow(), view.role, view.stage, view.q, searchRec).forEach(function (r) { if (r.source !== 'case') view.sel[r.key] = true; }); paint(); }
    else if (act === 'del-sel') {
      var keys = selectedKeys(); if (!keys.length) return;
      Promise.resolve(H.confirm('선택한 과제 ' + keys.length + '개를 지울까요? 되돌릴 수 없습니다. 이 과제들의 메일·서류는 지우지 않고 기타로 옮깁니다.')).then(function (ok) { if (!ok) return; view.sel = {}; view.select = false; return removeKeys(keys).then(paint); });
    }
    else if (act === 'back') { view.open = null; paint(); if (hist()) hist().push('tasks', ''); }
    else if (act === 'tab') { view.tab = v; paint(); }
    else if (act === 'guide-send' && p) { var gi = root.document.getElementById('tk-guide'), gt = (gi.value || '').trim(); if (gt) { gi.value = ''; H.guideSend(p.id, gt); } else gi.focus(); }
    else if (act === 'talk' && p) H.openGuide(p.id);
    else if (act === 'hold' && p) save(p, setStatus(p.text, '보류'));
    else if (act === 'resume' && p) save(p, setStatus(p.text, '진행'));
    else if (act === 'add-log' && p) { var i = root.document.getElementById('tk-log'), msg = (i.value || '').trim(); if (msg) { i.value = ''; save(p, addLog(p.text, H.today(), msg)); } else i.focus(); }
    else if (act === 'add-todo' && p) { var ti = root.document.getElementById('tk-todo'), tn = (ti.value || '').trim(), tdd = root.document.getElementById('tk-todo-due'); if (tn) save(p, addTodo(p.text, tn, tdd && tdd.value)); else ti.focus(); }
else if (act === 'dl-add' && p) {
var dl = (root.document.getElementById('tk-dl-label').value || '').trim(), dd = root.document.getElementById('tk-dl-due').value;
if (!dl || !dd) { var me = root.document.getElementById('tk-dl-msg'); if (me) me.textContent = '기한의 이름과 날짜를 모두 입력하세요.'; return; }
save(p, addTodo(p.text, dl, dd));
}
else if (onSubAct(t)) { /* todo-new · log-new · card-new · dl-open: 입력칸으로 옮겨 간다 */ }
else if (act === 'todo' && p) save(p, toggleTodo(p.text, Number(t.getAttribute('data-line'))));
    else if (act === 'del' && p) {
      Promise.resolve(H.confirm('「' + p.title + '」 과제의 계획서와 기록을 지울까요? 되돌릴 수 없습니다. 이 과제의 메일·서류는 지우지 않고 기타로 옮깁니다.')).then(function (ok) { if (!ok) return; view.open = null; return removeKeys(['guide:' + p.id]).then(paint); });
    }
    else if (!(root.TaskCard && root.TaskCard.onAct(t, paint))) onFileAct(t, paint);
  }
  /** "메일·서류" 탭의 단추 — 업무(Case) 상세도 함께 쓴다. 처리했으면 true */
  function onFileAct(t, repaint) {
    var act = t.getAttribute('data-act'), H = host(); if (!H) return false;
    if (act === 'unlink') { var L = links(), item = t.getAttribute('data-item'), old = L && L.get(item); if (L) L.set(item, 'etc', { kind: old && old.kind, label: old && old.label, box: old && old.box }); repaint(); }
    else if (act === 'etc-mail') H.showEtc('mail');
    else if (act === 'etc-docs') H.showEtc('docs');
    else if (act === 'file-open') H.showItem(t.getAttribute('data-item'), t.getAttribute('data-box'));
    else if (act === 'mail-new') H.newMail(t.getAttribute('data-key'));
    else if (act === 'doc-new') { H.newDoc(t.getAttribute('data-key')); var dn = t.getAttribute('data-name'); if (dn && H.notify) H.notify('서류 탭에서 “' + dn + '” 양식을 찾아 고르세요. 만든 서류는 이 과제에 자동으로 속합니다.'); }
    else if ((act === 'reply-yes' || act === 'reply-no') && root.TaskReplies) {
      var id = t.getAttribute('data-mail');
      if (act === 'reply-no') root.TaskReplies.reject(id);
      else {
        var done = root.TaskReplies.accept(id);
        if (done && H.notify) H.notify(done.saved ? '「' + done.candidate.taskTitle + '」 Task에 ‘메일 받기’ Event를 붙였습니다.' : '이 브라우저에 저장하지 못했습니다.');
        if (done && done.saved) report(done.eventId);
      }
      replies(); badge(); repaint();
    }
    else if (act.indexOf('rp-') === 0 && root.TaskReport) {
      var ev = t.getAttribute('data-ev'), kind = act.slice(3);
      if (kind === 'run') { report(ev); repaint(); }
      else if (root.TaskReport.choose(ev, kind) && (kind === 'todo' || kind === 'wait')) { badge(); repaint(); }   // 초안·직접 말하기는 SP 대화로 옮겨 가므로 다시 그리지 않는다
    }
    else return false;
    return true;
  }
  /** 요약을 맡기고, 끝나면 화면과 왼쪽 숫자를 고친다. */
  function report(eventId) {
    if (!root.TaskReport) return;
    root.TaskReport.run(eventId).then(function () { var H = host(); if (H && H.changed) H.changed(); else { badge(); refresh(); } });
  }
  function onChange(ev) {
    if (root.TaskCard && root.TaskCard.onKind(ev.target, paint)) return;
    var s = ev.target.closest && ev.target.closest('select[data-sel]'); if (!s) return;
    view[s.getAttribute('data-sel')] = s.value; view.sel = {}; paint();
  }
  function bind(el) {
    if (bound === el) return; bound = el;
    el.addEventListener('click', onClick);
    el.addEventListener('change', onChange);
    el.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' && !ev.isComposing && ev.target.id === 'tk-log') { var b = el.querySelector('[data-act="add-log"]'); if (b) b.click(); }
      else if (ev.key === 'Enter' && !ev.isComposing && ev.target.id === 'tk-todo') { var tb = el.querySelector('[data-act="add-todo"]'); if (tb) tb.click(); }
else if (ev.key === 'Enter' && !ev.isComposing && (ev.target.id === 'tk-dl-label' || ev.target.id === 'tk-dl-due')) { var db = el.querySelector('[data-act="dl-add"]'); if (db) db.click(); }
else if (ev.key === 'Enter' && !ev.isComposing && ev.target.getAttribute && ev.target.getAttribute('data-cardf') === 'value') { var c = el.querySelector('[data-act="card-add"]'); if (c) c.click(); } });
  }

  if (root.document) {
// 기한 드롭다운: 단추로 열고 닫으며, 바깥을 누르거나 Esc 를 누르면 닫힌다. 과제 상세(여기)와 업무 상세(case-ui.js) 모두 같은 마크업이라 문서에서 한 번만 듣는다.
root.document.addEventListener('click', function (ev) {
var t = ev.target; if (!t || !t.closest) return;
if (t.closest('[data-act="due-toggle"]')) setDue(!dueOpen);
else if (dueOpen && !t.closest('.tk-duewrap')) setDue(false);
});
root.document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape' && dueOpen) setDue(false); });
}

  var api = { render: render, refresh: refresh, replies: replies, sync: sync, home: home, search: search, rows: rows, titleOf: titleOf, currentKey: currentKey, open: openKey, filesHtml: filesHtml, cardHtml: cardHtml, eventsHtml: eventsHtml, activities: activities, onFileAct: onFileAct, subbarHtml: subbarHtml, hdrToolsHtml: hdrToolsHtml, kindOf: kindOf, kindInfoHtml: kindInfoHtml, dueMenuHtml: dueMenuHtml, setDue: setDue, onSubAct: onSubAct,
    _pure: { taskNo: taskNo, todosOf: todosOf, logsOf: logsOf, addLog: addLog, toggleTodo: toggleTodo, buildRows: buildRows, todayItems: todayItems, filterRows: filterRows, setStatus: setStatus, dday: dday, addTodo: addTodo },
    _reset: function () { view = freshView(); cases = []; findings = []; work = null; bound = false; histOn = null; dueOpen = false; } };
  root.TaskHome = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);

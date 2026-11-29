/* ═════════════════════════════════════════════════
   task-replies.js — 받은 답장을 Task 의 '메일 받기' Event 로(2026-11-29)
   - 어느 Task 에서 메일을 보낸 뒤 들어온 받은 메일 중, 답장으로 보이는 것을 찾아 "이 Task의 답장인가요?"라고 묻는다.
     사용자가 맞다고 하기 전에는 과제에 붙이지 않고 Event 도 만들지 않는다. 아니라고 한 짝은 다시 묻지 않는다.
   - 자동으로 붙이지 않는 이유: 지금 서버는 답장 식별 정보(In-Reply-To, 발송 메일 번호)를 저장하지 않고,
     보낸 사람 주소도 기호(-, _, + 등)를 지운 형태로만 준다. 주소가 같아 보여도 확실한 근거가 아니다.
   - 판단 근거(하나 이상): ① 제목에 보낸 메일의 제목이 들어 있음 ② 보낸 사람 표시 주소가 받는 사람과 같음 ③ 같은 도메인(공용 메일 도메인 제외).
   - 사용자가 받은 메일을 직접 어떤 과제로 옮겨도 '메일 받기' Event 를 남긴다.
   - AI 를 쓰지 않는다. 메일 본문은 읽지도 저장하지도 않는다.
   ═════════════════════════════════════════════════ */
(function (root) {
  'use strict';
  var KEY = 'navi_reply_dismissed_v1', MAX = 500, ETC = 'etc', EARLY = 5 * 60000;
  var PUBLIC = /^(gmail|googlemail|naver|daum|hanmail|nate|kakao|outlook|hotmail|live|yahoo|icloud|me|proton|protonmail)\./;
  var mem = null, found = [], sig = '';
  function disk() { return root.TaskAccount ? root.TaskAccount.store : root.localStorage; }

  /** 주소를 서버의 받은메일함 표기와 같은 형태로(소문자, a-z0-9@. 만) */
  function slug(a) { return String(a || '').toLowerCase().replace(/[^a-z0-9@.]/g, ''); }
  function addrs(s) { return (String(s || '').match(/[^\s<>(),;"']+@[^\s<>(),;"']+\.[A-Za-z]{2,}/g) || []).map(slug); }
  function domainKey(addr) {
    var d = String(addr).split('@')[1] || '', p = d.split('.');
    if (p.length < 2 || PUBLIC.test(d)) return '';
    return p.slice(/\.(co|go|or|ac|re|ne|pe)\.[a-z]{2}$/.test(d) ? -3 : -2).join('.');
  }
  function normSubject(s) {
    var t = String(s || '').replace(/\s+/g, ' ').trim().toLowerCase(), before;
    do { before = t; t = t.replace(/^(re|fw|fwd|aw|회신|답장|답변|전달)\s*(\[\d+\])?\s*[:：]\s*/, '').replace(/^\[[^\]]{1,40}\]\s*/, ''); } while (t !== before);
    return t;
  }
  function when(v) { return Date.parse(String(v || '').replace(' ', 'T')); }

  function dismissed() {
    if (mem) return mem;
    try { var v = JSON.parse(disk().getItem(KEY) || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; }
  }
  function dismiss(mailId, task) {
    var list = dismissed().concat([mailId + '|' + task]).slice(-MAX);
    try { disk().setItem(KEY, JSON.stringify(list)); mem = null; return true; } catch (e) { mem = list; return false; }
  }

  /** 보낸 메일 Event 하나와 받은 메일 하나를 견준다. 근거가 없으면 null */
  function compare(mail, sent) {
    var at = when(mail.created);
    if (isNaN(at) || at < sent.at - EARLY) return null;
    var from = addrs(mail.counterparty)[0] || slug(mail.counterparty), to = addrs(sent.withWhom);
    var same = to.indexOf(from) >= 0, dom = domainKey(from), sameDom = !!dom && to.some(function (a) { return domainKey(a) === dom; });
    var a = normSubject(mail.subject), b = normSubject(sent.what), subj = !!b && b !== '(제목 없음)' && (a === b || (b.length >= 12 && a.indexOf(b) >= 0));
    if (!same && !sameDom && !subj) return null;
    var why = [];
    if (subj) why.push('제목에 보낸 메일의 제목이 들어 있음');
    if (same) why.push('보낸 사람 표시 주소가 받는 사람과 같음');
    else if (sameDom) why.push('보낸 사람 도메인이 같음');
    return { score: (subj ? 4 : 0) + (same ? 2 : 0) + (sameDom ? 1 : 0), reasons: why, warn: !same && !sameDom ? '보낸 주소의 도메인이 메일을 보냈던 곳과 다릅니다.' : '' };
  }
  /** 아직 소속을 정한 적 없는 받은 메일마다, 미완료 Task 중 가장 가까운 하나를 후보로 */
  function match(inbox, openTasks) {
    var E = root.TaskEvents, L = root.TaskLinks;
    if (!E || !L) return [];
    var sent = E.all().filter(function (e) { return e.type === 'mail.sent'; }).map(function (e) { return { e: e, task: E.taskOf(e) }; })
      .filter(function (x) { return x.task !== ETC && openTasks[x.task] != null; });
    if (!sent.length) return [];
    var no = dismissed(), out = [];
    (inbox || []).forEach(function (m) {
      if (!m || m.direction !== 'received' || m.content_type !== 'kmail_inbound' || L.get('mail:' + m.id)) return;
      var best = null;
      sent.forEach(function (x) {
        if (no.indexOf(m.id + '|' + x.task) >= 0) return;
        var c = compare(m, x.e);
        if (c && (!best || c.score > best.score || (c.score === best.score && x.e.at > best.sentAt))) best = Object.assign(c, { task: x.task, sentAt: x.e.at, sentWhat: x.e.what });
      });
      if (best) out.push(Object.assign(best, { mailId: String(m.id), taskTitle: openTasks[best.task], from: String(m.counterparty || ''), subject: String(m.subject || '') || '(제목 없음)', at: when(m.created) }));
    });
    return out.sort(function (a, b) { return b.at - a.at; });
  }
  /** 사용자가 과제로 정한 받은 메일에 '메일 받기' Event 를 남긴다(이미 있으면 그대로). 반환 = 새로 남긴 수 */
  function record(inbox) {
    var E = root.TaskEvents, L = root.TaskLinks;
    if (!E || !L) return 0;
    var have = {}, n = 0;
    E.all().forEach(function (e) { if (e.type === 'mail.received') have[e.item] = true; });
    (inbox || []).forEach(function (m) {
      if (!m || m.direction !== 'received' || m.content_type !== 'kmail_inbound') return;
      var item = 'mail:' + m.id, rec = L.get(item), at = when(m.created);
      if (have[item] || !rec || rec.by !== 'user' || isNaN(at) || L.taskOf(item) === ETC) return;
      if (E.mailReceived({ task: L.taskOf(item), item: item, subject: m.subject, from: m.counterparty, at: at }).saved) n++;
    });
    return n;
  }
  /** 받은메일함이나 소속이 바뀐 뒤에 부른다. openTasks = { 과제 key: 제목 }(미완료만). 화면에 보일 것이 달라졌으면 true */
  function update(inbox, openTasks) {
    var n = record(inbox);
    found = match(inbox, openTasks || {});
    var s = found.map(function (c) { return c.mailId + '|' + c.task; }).join(',');
    var changed = n > 0 || s !== sig; sig = s;
    return changed;
  }
  function candidates(task) { return task ? found.filter(function (c) { return c.task === task; }) : found.slice(); }
  function take(mailId) { var c = found.filter(function (x) { return x.mailId === String(mailId); })[0] || null; if (c) { found = found.filter(function (x) { return x !== c; }); sig = ''; } return c; }
  /** "맞음": 메일을 그 Task 에 붙이고 '메일 받기' Event 를 남긴다. */
  function accept(mailId) {
    var c = take(mailId); if (!c) return null;
    var linked = root.TaskLinks.set('mail:' + c.mailId, c.task, { kind: 'mail', label: c.subject, box: 'inbox', taskTitle: c.taskTitle });
    var r = root.TaskEvents.mailReceived({ task: c.task, item: 'mail:' + c.mailId, subject: c.subject, from: c.from, at: c.at });
    return { candidate: c, saved: linked && r.saved, eventId: r.event.id };
  }
  /** "아니요": 이 메일과 이 Task 의 짝은 다시 묻지 않는다. 메일은 기타에 남는다. */
  function reject(mailId) { var c = take(mailId); if (c) dismiss(c.mailId, c.task); return c; }

  var api = { update: update, candidates: candidates, accept: accept, reject: reject, _pure: { slug: slug, addrs: addrs, domainKey: domainKey, normSubject: normSubject, compare: compare, match: match }, _reset: function () { found = []; sig = ''; mem = null; }, _KEY: KEY };
  root.TaskReplies = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);

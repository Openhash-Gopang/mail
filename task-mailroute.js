/* ═════════════════════════════════════════════════
   task-mailroute.js — 받은 메일을 일머리 SP 가 과제에 맞춰 옮기고 알린다(2026-12-02)
   - 받은 메일은 먼저 일머리 SP 에 넘어간다. SP 는 어느 과제의 메일인지 근거를 찾아, 근거가 분명하면 그 과제의 메일함으로 옮기고
     ('메일 받기' Event 도 남긴다), 분명하지 않으면 옮기지 않고 기본 과제 '기타'에 둔 채 그 사실을 알린다.
   - 알림(우측 위 종 모양, naviweb-notify.js)은 "메일이 도착했고 어느 과제의 메일함으로 옮겼다(또는 못 정해 기타에 두었다)"를 말한다.
   - 판단 근거(AI 를 쓰지 않고 메일 본문은 읽지도 저장하지도 않는다. 제목·보낸 사람·보낸 시각만 본다):
     ① 제목에 과제 식별 카드의 번호(출원번호·사건번호·접수번호)가 있음  ② 제목에 과제 제목이 들어 있음
     ③ 그 과제에서 보낸 메일의 답장으로 보임(task-replies.js 의 비교, 제목이 겹칠 때)  ④ 보낸 사람 주소가 식별 카드의 메일 주소와 같음, 또는 보낸 메일의 받는 사람과 같음(약한 근거)
     ①②③ 중 하나가 한 과제만 가리키거나, 약한 근거가 둘 이상 한 과제에 겹치면 옮긴다. 여러 과제를 가리키면 옮기지 않는다.
   - 옮긴 기록은 소속 기록(task-links.js)에 by='sp' 로 남는다. 사용자가 다른 과제로 옮기면 그 선택이 우선하며, 알림은 더는 '옮겼다'고 하지 않는다.
   - 처음 한 번은 기준만 잡는다: 이미 와 있던 메일은 건드리지 않고, 그 뒤 새로 온 메일만 다룬다.
   - 이 판단은 틀릴 수 있다. 틀리면 메일의 '과제 바꾸기'로 옮기면 된다.
   ═════════════════════════════════════════════════ */
(function (root) {
  'use strict';
  var KEY = 'navi_mail_route_v1', MAX_SEEN = 600, MAX_NOTES = 100, ETC = 'etc';
  var NUMS = { appno: 1, caseno: 1, rcptno: 1 };
  var mem = null;
  function disk() { return root.TaskAccount ? root.TaskAccount.store : root.localStorage; }
  function read() {
    if (mem) return mem;
    try { var v = JSON.parse(disk().getItem(KEY) || 'null'); if (v && Array.isArray(v.seen)) return v; } catch (e) {}
    return null;
  }
  function write(st) { try { disk().setItem(KEY, JSON.stringify(st)); mem = null; return true; } catch (e) { mem = st; return false; } }
  function flat(s) { return String(s || '').toLowerCase().replace(/[\s\-_.\/·,:;()\[\]「」“”"']/g, ''); }
  function cut(s, n) { return String(s == null ? '' : s).replace(/\s+/g, ' ').replace(/[<>]/g, '').trim().slice(0, n); }
  function when(v) { return Date.parse(String(v || '').replace(' ', 'T')); }

  /** 한 통을 과제들과 견준다. tasks = [{ key, title, items:[{kind,value}] }](미완료만), sent = '메일 보내기' Event 들.
      → { task, title, why, strong } 또는 { task:'', cand, why } (cand = 약하게 가리키는 과제 제목, 없으면 '') */
  function decide(mail, tasks, sent) {
    var R = root.TaskReplies && root.TaskReplies._pure, subj = flat(mail.subject), from = R ? (R.addrs(mail.counterparty)[0] || R.slug(mail.counterparty)) : '';
    var hits = {};   // key → { strong:[…], weak:[…] }
    function add(key, level, text) { var h = hits[key] || (hits[key] = { strong: [], weak: [] }); if (h[level].indexOf(text) < 0) h[level].push(text); }
    (tasks || []).forEach(function (t) {
      (t.items || []).forEach(function (x) {
        var v = flat(x.value);
        if (NUMS[x.kind] && v.length >= 6 && subj.indexOf(v) >= 0) add(t.key, 'strong', '제목에 식별 카드의 번호 ' + cut(x.value, 30) + '가 있음');
        else if (x.kind === 'addr' && R && from && R.slug(x.value) === from) add(t.key, 'weak', '보낸 사람 주소가 식별 카드의 메일 주소와 같음');
      });
      var ti = flat(t.title);
      if (ti.length >= 4 && subj.indexOf(ti) >= 0) add(t.key, 'strong', '제목에 과제 제목이 들어 있음');
    });
    if (R) {
      var open = {}; (tasks || []).forEach(function (t) { open[t.key] = 1; });
      (sent || []).forEach(function (e) {
        var k = root.TaskEvents ? root.TaskEvents.taskOf(e) : ''; if (!open[k]) return;
        var c = R.compare(mail, e); if (!c) return;
        if (c.score >= 4) add(k, 'strong', '그 과제에서 보낸 메일의 답장으로 보임(제목이 이어짐)');
        else if (c.score >= 3) add(k, 'weak', '그 과제에서 메일을 보낸 상대에게서 옴');
      });
    }
    var strong = [], weak = [];
    Object.keys(hits).forEach(function (k) {
      var h = hits[k];
      if (h.strong.length || h.weak.length >= 2) strong.push(k); else if (h.weak.length) weak.push(k);
    });
    var title = function (k) { var t = (tasks || []).filter(function (x) { return x.key === k; })[0]; return t ? t.title : ''; };
    if (strong.length === 1) { var k1 = strong[0], h1 = hits[k1]; return { task: k1, title: title(k1), why: (h1.strong.length ? h1.strong : h1.weak).join(', '), strong: h1.strong.length > 0 }; }
    var cand = strong.length > 1 ? strong : weak;
    return { task: '', cand: cand.length === 1 ? title(cand[0]) : '', why: strong.length > 1 ? '여러 과제에 걸쳐 있어 하나로 정하지 못함' : cand.length ? '근거가 약해 옮기지 않음' : '' };
  }

  /** 받은메일함을 훑어 새로 온 메일을 처리한다. 반환 = 새로 처리한 수(0 이면 화면에 달라질 것이 없다) */
  function route(inbox, tasks, now) {
    var L = root.TaskLinks, E = root.TaskEvents; if (!L || !E || !Array.isArray(inbox)) return 0;
    var st = read(), mails = inbox.filter(function (m) { return m && m.direction === 'received' && m.content_type === 'kmail_inbound' && m.id != null; });
    if (!st) { write({ seen: mails.map(function (m) { return String(m.id); }).slice(-MAX_SEEN), notes: [] }); return 0; }
    var seen = {}, n = 0, sent = E.all().filter(function (e) { return e.type === 'mail.sent'; }), at = now || Date.now();
    st.seen.forEach(function (id) { seen[id] = 1; });
    mails.forEach(function (m) {
      var id = String(m.id); if (seen[id]) return;
      seen[id] = 1; st.seen.push(id);
      var item = 'mail:' + id, subject = cut(m.subject, 120) || '(제목 없음)', from = cut(m.counterparty, 80);
      if (L.get(item)) return;   // 사용자가 이미 정했거나 다른 기기에서 정함
      var d = decide(m, tasks, sent), note = { mail: id, subject: subject, from: from, at: at };
      if (d.task) {
        L.set(item, d.task, { kind: 'mail', label: subject, box: 'inbox', taskTitle: d.title, by: 'sp' });
        E.mailReceived({ task: d.task, item: item, subject: subject, from: m.counterparty, at: when(m.created) || at, how: '일머리 SP가 옮김 — ' + d.why });
        note.task = d.task; note.title = d.title; note.why = d.why;
      } else { note.task = ''; note.cand = d.cand || ''; note.why = d.why || ''; }
      st.notes.push(note); n++;
    });
    st.seen = st.seen.slice(-MAX_SEEN); st.notes = st.notes.slice(-MAX_NOTES);
    write(st);
    return n;
  }

  /** 알림에 보일 기록. 옮겼다고 한 메일을 사용자가 다른 과제로 옮겼으면 '옮겼다'고 하지 않는다(그 알림은 뺀다). */
  function notices() {
    var st = read(), L = root.TaskLinks; if (!st) return [];
    return st.notes.map(function (x) {
      var cur = L ? L.taskOf('mail:' + x.mail) : ETC;
      if (x.task && cur !== x.task) return null;
      var who = x.from ? x.from + ' · ' : '', sub = '“' + x.subject.slice(0, 50) + '”';
      if (x.task) return { key: 'route|' + x.mail, mail: x.mail, task: x.task, moved: true, go: 'task:' + x.task, at: x.at,
        msg: '메일이 도착해 「' + x.title + '」 과제의 메일함으로 옮겼습니다 · ' + who + sub + ' (근거: ' + x.why + ')' };
      if (cur !== ETC) return null;   // 사용자가 직접 과제를 정함
      return { key: 'route|' + x.mail, mail: x.mail, task: '', moved: false, go: 'mail', at: x.at,
        msg: '메일이 도착했지만 어느 과제의 메일인지 정하지 못해 「기타」 메일함에 두었습니다 · ' + who + sub + (x.cand ? ' (가장 가까운 과제: 「' + x.cand + '」 — 맞으면 메일에서 옮기세요)' : '') };
    }).filter(Boolean).reverse();
  }
  function noticeOf(mailId) { return notices().filter(function (x) { return x.mail === String(mailId); })[0] || null; }

  var api = { route: route, notices: notices, noticeOf: noticeOf, _pure: { decide: decide, flat: flat }, _reset: function () { mem = null; }, _KEY: KEY };
  root.TaskMailRoute = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);

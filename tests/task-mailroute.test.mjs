// 받은 메일을 일머리 SP 가 과제에 맞춰 옮기고, 알림이 그 사실을 말한다
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const mem = new Map();
globalThis.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
const L = (await import('../task-links.js')).default;
const E = (await import('../task-events.js')).default;
await import('../task-replies.js');
const M = (await import('../task-mailroute.js')).default;
const R = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');

const T0 = Date.parse('2026-12-02T01:00:00Z');
const TASKS = [
  { key: 'guide:p', title: '특허 출원 - Openhash Architecture', items: [{ kind: 'appno', value: '10-2026-0012345' }, { kind: 'addr', value: 'kipo@example.go.kr' }] },
  { key: 'guide:s', title: '임대차 소송', items: [{ kind: 'caseno', value: '2026가단12345' }] },
];
const mail = (id, subject, from = 'someone@example.com', at = '2026-12-02 10:00:00') => ({ id, direction: 'received', content_type: 'kmail_inbound', subject, counterparty: from, created: at });
const reset = () => { mem.clear(); M._reset(); };

test('근거: 번호·제목·답장이 한 과제만 가리키면 옮기고, 여러 과제나 근거 없음은 옮기지 않는다', () => {
  reset();
  const d = M._pure.decide;
  assert.equal(d(mail('1', '[특허청] 출원번호 10-2026-0012345 의견제출통지서'), TASKS, []).task, 'guide:p');
  assert.equal(d(mail('2', '사건 2026가단12345 변론기일 지정'), TASKS, []).task, 'guide:s');
  assert.equal(d(mail('3', 'Re: 특허 출원 - Openhash Architecture 보정 안내'), TASKS, []).task, 'guide:p');
  const none = d(mail('4', '안녕하세요 점심 같이 해요'), TASKS, []);
  assert.equal(none.task, '');
  const both = d(mail('5', '10-2026-0012345 및 2026가단12345 관련'), TASKS, []);
  assert.equal(both.task, '', '두 과제를 가리키면 정하지 않는다');
  assert.match(both.why, /여러 과제/);
  // 약한 근거 하나(보낸 주소만 같음)는 옮기지 않고 후보로만 말한다
  const weak = d(mail('6', '안내드립니다', 'kipo@example.go.kr'), TASKS, []);
  assert.equal(weak.task, '');
  assert.equal(weak.cand, '특허 출원 - Openhash Architecture');
});

test('보낸 메일의 답장으로 보이면 옮긴다(제목이 이어짐)', () => {
  reset();
  const s = E.mailSent({ task: 'guide:p', to: ['kipo@example.go.kr'], subject: '보정서 제출 문의드립니다' }, T0 - 3600000);
  assert.ok(s.saved || s.event);
  const sent = E.all().filter((e) => e.type === 'mail.sent');
  const d = M._pure.decide(mail('7', 'Re: 보정서 제출 문의드립니다', 'kipo@example.go.kr'), TASKS, sent);
  assert.equal(d.task, 'guide:p');
  assert.match(d.why, /답장/);
});

test('처음에는 기준만 잡고, 그 뒤 새로 온 메일만 옮긴다. 옮기면 소속·Event·알림 기록이 남는다', () => {
  reset();
  const first = [mail('old', '10-2026-0012345 오래된 메일')];
  assert.equal(M.route(first, TASKS, T0), 0);
  assert.equal(L.get('mail:old'), null, '이미 와 있던 메일은 건드리지 않는다');
  const inbox = first.concat([mail('n1', '출원번호 10-2026-0012345 심사 안내'), mail('n2', '점심 약속', 'a@b.com')]);
  assert.equal(M.route(inbox, TASKS, T0), 2);
  assert.equal(L.taskOf('mail:n1'), 'guide:p');
  assert.equal(L.get('mail:n1').by, 'sp');
  assert.equal(L.taskOf('mail:n2'), 'etc');
  const ev = E.all().filter((e) => e.type === 'mail.received' && e.item === 'mail:n1');
  assert.equal(ev.length, 1);
  assert.match(ev[0].how, /일머리 SP가 옮김/);
  assert.equal(M.route(inbox, TASKS, T0), 0, '같은 메일을 다시 처리하지 않는다');
  const ns = M.notices();
  const moved = ns.find((x) => x.mail === 'n1'), left = ns.find((x) => x.mail === 'n2');
  assert.equal(moved.go, 'task:guide:p');
  assert.ok(moved.msg.includes('「특허 출원 - Openhash Architecture」 과제의 메일함으로 옮겼습니다') && moved.msg.includes('근거'));
  assert.ok(left.msg.includes('정하지 못해 「기타」 메일함에 두었습니다') && left.go === 'mail');
  assert.equal(M.noticeOf('n1').mail, 'n1');
});

test('사용자가 이미 정한 메일은 건드리지 않고, 사용자가 옮기면 알림은 더는 옮겼다고 하지 않는다', () => {
  reset();
  M.route([], TASKS, T0);
  L.set('mail:u1', 'guide:s', { kind: 'mail', label: 'x', box: 'inbox', taskTitle: '임대차 소송', by: 'user' });
  M.route([mail('u1', '출원번호 10-2026-0012345')], TASKS, T0);
  assert.equal(L.taskOf('mail:u1'), 'guide:s', '사용자 선택이 우선');
  M.route([mail('m1', '출원번호 10-2026-0012345 안내')], TASKS, T0);
  assert.equal(M.notices().filter((x) => x.mail === 'm1')[0].moved, true);
  L.set('mail:m1', 'guide:s', { kind: 'mail', label: 'x', box: 'inbox', taskTitle: '임대차 소송', by: 'user' });
  assert.equal(M.notices().filter((x) => x.mail === 'm1').length, 0);
  // 못 정해 기타에 둔 메일을 사용자가 과제로 옮겨도 그 알림은 빠진다
  M.route([mail('m2', '점심 약속')], TASKS, T0);
  assert.equal(M.notices().filter((x) => x.mail === 'm2')[0].moved, false);
  L.set('mail:m2', 'guide:p', { kind: 'mail', label: 'x', box: 'inbox', taskTitle: '특허', by: 'user' });
  assert.equal(M.notices().filter((x) => x.mail === 'm2').length, 0);
});

test('연결: 과제 홈이 답장 확인 전에 옮기고, 종 알림이 기록을 보이며, 알림 문구가 이 결과를 쓴다', () => {
  const h = R('desktop.html');
  assert.ok(h.indexOf('src="task-mailroute.js?v=') > h.indexOf('src="task-replies.js?v=') && h.indexOf('src="task-mailroute.js?v=') < h.indexOf('src="task-home.js?v='));
  assert.ok(h.indexOf('    _mailReplies();   // 일머리 SP') < h.indexOf('    _mailNotifyCheck();\n', h.indexOf('    _mailReplies();   // 일머리 SP')));
  assert.ok(h.includes("go.indexOf('task:') === 0") && h.includes('TaskMailRoute.noticeOf(m.id)'));
  assert.ok(R('task-home.js').includes('root.TaskMailRoute.route(inbox, tasks)'));
  const n = R('naviweb-notify.js');
  assert.ok(n.includes('TaskMailRoute.notices()') && n.includes('window.NaviwebNotify = '));
  assert.ok(R('ops/naviweb-proxy/mail-paths.js').includes('"task-mailroute.js"'));
});

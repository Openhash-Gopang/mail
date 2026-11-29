// Task 와 Event — 메일 보내기 Event 는 소속 과제 하나에 남고, 자료를 옮기면 함께 옮겨진다
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const mem = new Map();
globalThis.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
const L = (await import('../task-links.js')).default;
const E = (await import('../task-events.js')).default;
const T0 = Date.parse('2026-11-29T00:00:00Z');
const send = (o, t = T0) => E.mailSent(Object.assign({ task: 'guide:g1', subject: '문의', to: ['a@example.com'], who: 'me@naviweb.kr' }, o), t);

test('메일 보내기 Event 는 6하 원칙을 담고 본문은 담지 않으며, 같은 메일은 한 번만 적는다', () => {
  mem.clear();
  const r = send({ item: 'mail:1', cc: ['b@example.com'], attachments: 2, why: '배포 확인', body: '본문' });
  assert.equal(r.saved, true);
  assert.equal(r.event.withWhom, 'a@example.com (참조 1명)');
  assert.equal(r.event.how, '‘보내기’를 눌러 발송 · 첨부 2개');
  assert.equal(JSON.stringify(r.event).includes('본문'), false);
  send({ item: 'mail:1' }, T0 + 5000);
  assert.equal(E.forTask('guide:g1').length, 1);
  const h = E.listHtml('guide:g1', [{ date: '2026-11-28', text: '초안 <작성>' }]);
  for (const k of ['메일 보내기', '누가', '누구에게', '언제', '어디서', '무엇을', '어떻게', '왜', '2026-11-29 09:00', '초안 &lt;작성&gt;']) assert.ok(h.includes(k), k);
});

test('Event 는 과제 하나에만 속하고, 메일을 옮기면 함께 옮겨진다', () => {
  mem.clear();
  L.set('mail:2', 'guide:g1', { kind: 'mail' });
  send({ item: 'mail:2' });
  L.set('mail:2', 'guide:g2', { kind: 'mail' });
  assert.deepEqual([E.forTask('guide:g1').length, E.forTask('guide:g2').length], [0, 1]);
});

test('과제를 정하지 않으면 기타, 과제를 지우면 Event 는 남고 기타로 옮겨진다', () => {
  mem.clear();
  send({ task: '' });
  send({ task: 'guide:g3', subject: '번호 없음' }, T0 + 1);
  assert.equal(E.forTask('etc').length, 1);
  L.dropTask('guide:g3');
  assert.equal(E.forTask('etc').length, 2);
});

test('메일 번호를 몰랐으면 보낸메일함에서 찾은 번호를 Event 에 붙인다', () => {
  mem.clear();
  L.pend('guide:g1', '나중 번호', T0);
  send({ subject: '나중 번호' }, T0 + 20);
  assert.equal(L.matchPending([{ id: '77', subject: '나중 번호', created: '2026-11-29 00:00:10Z' }], T0 + 30000), 1);
  assert.equal(E.all()[0].item, 'mail:77');
});

test('보내기에 성공한 뒤에만 Event 를 남긴다', () => {
  const s = readFileSync(new URL('../desktop.html', import.meta.url), 'utf8');
  const f = s.slice(s.indexOf('async function _mailSend()'));
  const post = f.indexOf("kmailApi('/mail/send'"), rec = f.indexOf('_mailEventSent(data, subject, rc)');
  assert.ok(post > 0 && rec > post);
  assert.ok(s.indexOf('src="task-events.js?v=') > s.indexOf('src="task-links.js?v='));
});

test('Event 는 한 줄로 보이고, 펼치면 상세와 메일 링크가 있다', () => {
  mem.clear();
  send({ item: 'mail:9', subject: '링크 <확인>' });
  const h = E.listHtml('guide:g1');
  assert.match(h, /<details data-evid="[^"]+"><summary>/);
  assert.ok(h.includes('data-act="file-open" data-item="mail:9" data-box="sent">메일 열기'));
  assert.ok(h.includes('a@example.com · 링크 &lt;확인&gt;'));
  mem.clear();
  send({ item: '' });
  assert.ok(E.listHtml('guide:g1').includes('data-item="mail:" data-box="sent">보낸메일함에서 찾기'));
});

test('메일 번호를 받지 못하면 보낸 직후 보낸메일함을 읽어 연결한다', () => {
  const s = readFileSync(new URL('../desktop.html', import.meta.url), 'utf8');
  assert.ok(s.includes('TaskLinks.pend(_mailTaskWant, subject); _mailResolvePending(); }'));
  assert.ok(s.includes("TaskLinks.matchPending(await _mailFetchBox('sent'))"));
});

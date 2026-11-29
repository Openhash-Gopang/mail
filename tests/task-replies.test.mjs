// 받은 답장 — 확인하기 전에는 붙이지 않고, 맞다고 하면 '메일 받기' Event 로 남는다
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const mem = new Map();
globalThis.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
const L = (await import('../task-links.js')).default;
const E = (await import('../task-events.js')).default;
const R = (await import('../task-replies.js')).default;
const T0 = Date.parse('2026-11-29T00:36:00Z');
const SUBJ = 'Account suspend/unsuspend and token revocation - nounweb';
const OPEN = { 'guide:g1': 'GitHub 계정 장애 복구' };
const mail = (o) => Object.assign({ id: 'm1', direction: 'received', content_type: 'kmail_inbound', counterparty: 'support@github.com', subject: 'Re: ' + SUBJ, body: '비밀 본문', created: '2026-11-29 05:00:00.000Z' }, o);
function reset() { mem.clear(); R._reset(); E.mailSent({ task: 'guide:g1', item: 'mail:s1', subject: SUBJ, to: ['support@github.com'], who: 'me@naviweb.kr' }, T0); }

test('답장 후보는 묻기만 하고, 확인하기 전에는 과제에 붙이지 않는다', () => {
  reset();
  assert.equal(R.update([mail()], OPEN), true);
  const [c] = R.candidates('guide:g1');
  assert.deepEqual([c.mailId, c.task, c.reasons.length, c.warn], ['m1', 'guide:g1', 2, '']);
  assert.equal(L.get('mail:m1'), null);
  assert.equal(E.forTask('guide:g1').length, 1);
  assert.equal(R.update([mail()], OPEN), false);
});

test('맞다고 하면 메일을 과제에 붙이고 메일 받기 Event 를 한 번만 남기며 본문은 담지 않는다', () => {
  reset(); R.update([mail()], OPEN);
  assert.equal(R.accept('m1').saved, true);
  assert.equal(L.taskOf('mail:m1'), 'guide:g1');
  R.update([mail()], OPEN);
  const ev = E.forTask('guide:g1').filter((e) => e.type === 'mail.received');
  assert.equal(ev.length, 1);
  assert.equal(ev[0].at, Date.parse('2026-11-29T05:00:00.000Z'));
  assert.equal(JSON.stringify(ev).includes('비밀 본문'), false);
  assert.equal(R.candidates().length, 0);
  const h = E.listHtml('guide:g1', []);
  for (const k of ['메일 받기', '메일 보내기', 'data-item="mail:m1" data-box="inbox"', '확인 후 기록', '확인하지 않았습니다']) assert.ok(h.includes(k), k);
  assert.ok(h.indexOf('메일 받기') < h.indexOf('메일 보내기'));
  L.set('mail:m1', 'etc', { kind: 'mail' });
  assert.equal(E.forTask('guide:g1').length, 1);
});

test('아니라고 하면 같은 짝은 다시 묻지 않고 메일은 기타에 남는다', () => {
  reset(); R.update([mail()], OPEN);
  R.reject('m1'); R._reset(); R.update([mail()], OPEN);
  assert.equal(R.candidates().length, 0);
  assert.equal(L.taskOf('mail:m1'), 'etc');
});

test('근거가 없거나, 보낸 때보다 앞서거나, 알림 기록이거나, 과제가 끝났으면 묻지 않는다', () => {
  reset();
  for (const m of [mail({ counterparty: 'news@other.com', subject: '광고' }), mail({ created: '2026-11-28 23:00:00Z' }), mail({ content_type: 'kmail_digest' }), mail({ direction: 'sent' })]) { R.update([m], OPEN); assert.equal(R.candidates().length, 0, JSON.stringify(m)); }
  R.update([mail()], {});
  assert.equal(R.candidates().length, 0);
});

test('도메인만 같거나 제목만 같은 경우도 묻되, 다른 도메인은 알리고 공용 메일 도메인은 근거로 삼지 않는다', () => {
  reset();
  R.update([mail({ counterparty: 'noreply@support.github.com', subject: '[GitHub Support] 접수 안내' })], OPEN);
  assert.deepEqual(R.candidates()[0].reasons, ['보낸 사람 도메인이 같음']);
  R.update([mail({ counterparty: 'support@githubsupport.com', subject: '[GitHub Support] Re: ' + SUBJ })], OPEN);
  assert.match(R.candidates()[0].warn, /다릅니다/);
  const P = R._pure;
  assert.equal(P.domainKey('a@gmail.com'), '');
  assert.equal(P.domainKey('a@mail.moj.go.kr'), 'moj.go.kr');
  assert.deepEqual(P.addrs('No-Reply@Git-Hub.com (참조 1명)'), ['noreply@github.com']);
});

test('받은 메일을 사용자가 직접 과제로 옮겨도 메일 받기 Event 가 남고, 따라가기 지정·기타는 남기지 않는다', () => {
  reset();
  L.set('mail:m2', 'guide:g1', { kind: 'mail' });
  L.set('mail:m3', 'etc', { kind: 'mail' });
  L.inherit('mail:m4', 'mail:m2', { kind: 'mail' });
  R.update([mail({ id: 'm2' }), mail({ id: 'm3' }), mail({ id: 'm4' })], OPEN);
  assert.deepEqual(E.all().filter((e) => e.type === 'mail.received').map((e) => e.item), ['mail:m2']);
});

test('desktop.html 은 답장 모듈을 싣고 받은메일함과 소속이 바뀔 때 다시 계산한다', () => {
  const s = readFileSync(new URL('../desktop.html', import.meta.url), 'utf8');
  assert.ok(s.indexOf('src="task-replies.js?v=') > s.indexOf('src="task-events.js?v='));
  assert.ok(s.includes('inbox: () => _mailInboxCache'));
  assert.equal((s.match(/\n\s+_mailReplies\(\);/g) || []).length, 3);
});

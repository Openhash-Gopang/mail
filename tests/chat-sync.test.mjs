// 폰↔PC 대화 동기화 화면 모듈 — 순수 함수 (2026-12-05)
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const CS = require('../chat-sync.js');
const P = CS._pure;
const MIN = 60000;

test('대기 중인 지시는 10분이 지나면 만료로 보인다', () => {
  const c = { status: 'queued', created: 1000 };
  assert.equal(P.viewStatus(c, 1000 + 9 * MIN), 'queued');
  assert.equal(P.viewStatus(c, 1000 + 10 * MIN + 1), 'expired');
  assert.equal(P.viewStatus({ status: 'running', created: 1 }, 1e12), 'running');
  assert.equal(P.isActive({ status: 'running', created: 1 }, 1e12), true);
  assert.equal(P.isActive({ status: 'done', created: 1 }, 1e12), false);
});

test('목록 합치기: 바뀐 것은 덮고, 서버에 없는 id 는 지운다', () => {
  const cache = { a: { id: 'a', status: 'queued', created: 1 }, b: { id: 'b', status: 'done', created: 2 } };
  const r = P.mergeCmds(cache, { cmds: [{ id: 'a', status: 'running', created: 1 }, { id: 'c', status: 'queued', created: 3 }], ids: ['a', 'c'] });
  assert.deepEqual(Object.keys(r).sort(), ['a', 'c']);
  assert.equal(r.a.status, 'running');
  assert.equal(cache.a.status, 'queued');   // 원본은 바꾸지 않는다
  assert.deepEqual(P.sorted(r).map((c) => c.id), ['c', 'a']);
});

test('PC 는 가장 오래된 대기 지시를 고르고, 지정된 다른 PC 의 것은 건너뛴다', () => {
  const now = 100 * MIN;
  const cache = {
    n: { id: 'n', status: 'queued', created: now - 1 * MIN },
    o: { id: 'o', status: 'queued', created: now - 3 * MIN },
    t: { id: 't', status: 'queued', created: now - 5 * MIN, target: 'other-pc' },
    e: { id: 'e', status: 'queued', created: now - 20 * MIN },   // 만료
    r: { id: 'r', status: 'running', created: now - 9 * MIN },
  };
  assert.equal(P.pickQueued(cache, 'mypc', now).id, 'o');
  assert.equal(P.pickQueued({ r: cache.r }, 'mypc', now), null);
  assert.equal(P.pickQueued({ t: cache.t }, 'other-pc', now).id, 't');
});

test('승인 단계의 종류를 답의 끝부분으로 가늠한다', () => {
  assert.equal(P.approvalKind('수수료 46,000원을 결제할까요?'), 'payment');
  assert.equal(P.approvalKind('정부24에 로그인해 주세요'), 'login');
  assert.equal(P.approvalKind('등본을 발급할까요?'), 'issue');
  assert.equal(P.approvalKind('이 내용으로 출원서를 제출할까요?'), 'submit');
  assert.equal(P.approvalKind('이메일을 보내도 될까요?'), 'submit');
  assert.equal(P.approvalKind('계속할까요?'), 'other');
  assert.equal(P.approvalKind('긴 앞부분 '.repeat(200) + '결제할까요?'), 'payment');
});

test('다른 기기의 새 대화만, 시간순으로 — 내 것·이미 본 것은 뺀다', () => {
  const devices = [
    { id: 'me', entries: [{ id: 'm1', ts: 5, role: 'user', text: '내 글' }] },
    { id: 'pc', entries: [{ id: 'p2', ts: 30, role: 'assistant', text: '답' }, { id: 'p1', ts: 10, role: 'user', text: '질문' }, { id: 'p0', ts: 1, role: 'user', text: '본 것' }] },
    { id: 'x', unchanged: true },
  ];
  const r = P.freshEntries(devices, 'me', { p0: 1 }, 0);
  assert.deepEqual(r.map((e) => e.id), ['p1', 'p2']);
  assert.equal(r[0].from, 'pc');
  assert.deepEqual(P.freshEntries(devices, 'me', {}, 1).map((e) => e.id), ['p2']);   // 한도: 가장 최근 것
});

test('PC 화면은 대화가 비었거나 10분 넘게 쓰지 않았을 때만 지시를 받는다', () => {
  assert.equal(P.quietEnough(0, Date.now(), Date.now()), true);
  assert.equal(P.quietEnough(4, 1000, 1000 + 2 * MIN), false);
  assert.equal(P.quietEnough(4, 1000, 1000 + 10 * MIN), true);
});

test('요약은 공백을 줄이고 길면 줄임표를 붙인다', () => {
  assert.equal(P.summary('  가  나\n다 ', 100), '가 나 다');
  assert.equal(P.summary('가'.repeat(50), 10), '가'.repeat(9) + '…');
});

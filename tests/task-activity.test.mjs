// 과제 목록의 Event 는 개수가 아니라 진행 중·완료한 행위다. 주소록·양식함은 과제 화면에 없다.
import test from 'node:test';
import assert from 'node:assert/strict';
const mem = new Map();
globalThis.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
const L = (await import('../task-links.js')).default;
const E = (await import('../task-events.js')).default;
const T = (await import('../task-home.js')).default;
const H = (await import('../hub.js')).default;

function setup() {
  mem.clear(); T._reset();
  E.mailSent({ task: 'guide:g1', item: 'mail:s1', subject: '문의', to: ['a@example.com'] }, Date.parse('2026-11-29T00:36:00Z'));
  L.set('mail:s1', 'guide:g1', { kind: 'mail', label: '문의', box: 'sent' });
}

test('보낸 메일은 완료 Event 한 번, 서류 상태를 모르면 추측하지 않고, 메일 초안은 진행 중', () => {
  setup();
  L.set('doc:d1', 'guide:g1', { kind: 'doc', label: '이의 신청서' });
  L.set('sdraft:m2', 'guide:g1', { kind: 'sdraft', label: '추가 설명', box: 'drafts' });
  const a = T.activities('guide:g1', [{ date: '2026-11-28', text: '보안 기록 확인' }]);
  assert.deepEqual(a.map((x) => [x.state, x.name]), [['run', '메일 작성'], ['done', '메일 보내기'], ['done', '직접 적은 기록'], ['unknown', '서류 작성']]);
});

test('과제 화면 머리글에는 주소록·양식함이 없고, 각각 메일·서류 화면에만 있다', () => {
  const boxes = ['tasks', 'mail', 'docs'].map((k) => ({ getAttribute: () => k, innerHTML: '' }));
  globalThis.document = { querySelectorAll: () => boxes };
  H.fillHeaders();
  delete globalThis.document;
  assert.deepEqual(boxes.map((b) => [b.innerHTML.includes('>주소록<'), b.innerHTML.includes('>양식함<')]), [[false, false], [true, false], [false, true]]);
});

test('주소록·양식함에서 돌아가는 곳은 메일·서류다', () => {
  const back = (k) => { const el = { getAttribute: () => k, innerHTML: '' }; H.fillBack(el, '', ''); return /data-hub-act="([^"]+)">← ([^<]+)</.exec(el.innerHTML).slice(1); };
  assert.deepEqual([back('contacts'), back('myforms'), back('mail')], [['tab-mail', '메일'], ['tab-docs', '서류'], ['tab-mail', '메일']]);
});

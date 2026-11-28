import test from 'node:test';
import assert from 'node:assert/strict';
const H = (await import('../hub.js')).default._pure;
const L = (await import('../task-links.js')).default;

function memory() { const m = new Map(); globalThis.localStorage = { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); } }; }

test('소속 규칙: 모든 메일·서류는 과제 하나에만 속하고, 정하지 않았으면 기타다', () => {
  memory(); L.setResolver(null);
  assert.equal(L.taskOf('mail:new'), 'etc');
  assert.ok(L.set('doc:1', 'guide:a', { kind: 'doc', label: '신청서', taskTitle: '응모' }, 1));
  L.set('doc:1', 'case:b', { kind: 'doc', label: '신청서' }, 2);   // 옮기면 앞의 과제에서는 빠진다
  assert.equal(L.taskOf('doc:1'), 'case:b');
  assert.equal(L.forTask('guide:a').length, 0);
  assert.equal(L.forTask('case:b').length, 1);
  assert.deepEqual(L.get('doc:1').hist.map((x) => x.task), ['guide:a', 'case:b']);   // 옮긴 순서가 이력으로 남는다
  L.set('doc:1', '', { kind: 'doc', label: '신청서' }, 3);   // 빈 값은 기타 — 어디에도 속하지 않는 상태는 없다
  assert.equal(L.taskOf('doc:1'), 'etc');
  assert.equal(L.forTask('etc').length, 1);
});

test('소속 규칙: 과제를 지우면 그 메일·서류는 기타로 옮겨지고, 없는 과제를 가리키는 기록은 기타로 본다', () => {
  memory(); L.setResolver(null);
  L.set('doc:1', 'guide:a', { kind: 'doc', label: '신청서' }, 1);
  L.set('mail:2', 'guide:a', { kind: 'mail', label: '안내' }, 2);
  L.set('doc:3', 'case:b', { kind: 'doc', label: '위임장' }, 3);
  L.dropTask('guide:a', 4);
  assert.deepEqual(L.forTask('etc').map((x) => x.item).sort(), ['doc:1', 'mail:2']);
  assert.equal(L.get('doc:1').hist.at(-1).by, 'task-deleted');
  assert.equal(L.taskOf('doc:3'), 'case:b');
  L.setResolver((t) => t !== 'case:b');
  assert.equal(L.taskOf('doc:3'), 'etc');
  L.setResolver(null);
});

test('소속 규칙: 회신 초안은 원래 받은 메일의 과제를 따르고, 사용자가 옮긴 초안은 따라가지 않는다', () => {
  memory(); L.setResolver(null);
  L.inherit('sdraft:d1', 'mail:m1', { kind: 'sdraft', label: '회신' }, 1);
  assert.equal(L.taskOf('sdraft:d1'), 'etc');
  L.set('mail:m1', 'guide:a', { kind: 'mail', label: '보정요청' }, 2);
  assert.equal(L.taskOf('sdraft:d1'), 'guide:a');
  assert.ok(L.forTask('guide:a').some((x) => x.item === 'sdraft:d1'));
  L.set('sdraft:d1', 'case:b', { kind: 'sdraft', label: '회신' }, 3);
  L.inherit('sdraft:d1', 'mail:m1', { kind: 'sdraft', label: '회신' }, 4);   // 이미 기록이 있으면 덮지 않는다
  L.set('mail:m1', 'guide:c', { kind: 'mail', label: '보정요청' }, 5);
  assert.equal(L.taskOf('sdraft:d1'), 'case:b');
});

test('서류 목록: 같은 이름의 이력은 서류 한 줄로 합치고, 서류 없는 이력은 따로 남긴다', () => {
  const rows = H.docRows([{ id: 'd1', title: '신청서', updated: 10 }], [{ id: 'd2', title: '위임장', updated: 20, hasFile: true }],
    [{ id: 'h1', title: '위임장', state: 'submitted', label: '제출', at: 30, agency: '등기소' }, { id: 'h2', title: '증명서', state: 'issued', label: '발급', at: 5, agency: '정부24', hasFile: true }]);
  assert.deepEqual(rows.map((r) => [r.id, r.state]), [['d2', 'submitted'], ['d1', 'draft'], ['h2', 'issued']]);
  assert.equal(rows[0].agency, '등기소');
  assert.equal(rows[2].source, 'history');
  assert.deepEqual(H.nextAction(rows[1]), ['resume', '이어 쓰기']);
});

test('새 과제: 역할에 따라 만들 수 있는 방법이 다르고, 과제 유형은 고르지 않는다', () => {
  const solo = H.newTaskChoices('solo', true);
  assert.deepEqual([solo.consult, solo.direct, solo.email], [true, true, false]);
  const prov = H.newTaskChoices('provider', true);
  assert.deepEqual([prov.consult, prov.direct, prov.email], [false, true, true]);
  assert.equal(H.newTaskChoices('solo', false).direct, false);
});
test('머리글: 탭은 과제·메일·서류 셋이고 만들기 단추는 하나다', () => {
  const h = H.headerHtml('docs');
  assert.equal((h.match(/role="tab"/g) || []).length, 3);
  assert.match(h, /aria-selected="true" data-hub-act="tab-docs"/);
  assert.equal((h.match(/hub-new/g) || []).length, 1);
  for (const a of ['contacts', 'forms', 'notif', 'sim', 'new-task', 'new-mail', 'new-campaign', 'new-doc', 'othersite']) assert.ok(h.includes('data-hub-act="' + a + '"'), a);
});

test('서류 목록의 과제 걸러 보기: "기타"는 과제를 정하지 않은 서류만 보여 준다', () => {
  memory(); L.setResolver(null);
  L.set('doc:2', 'guide:a', { kind: 'doc', label: '위임장' }, 1);
  const rows = [{ id: '1', title: '신청서', state: 'draft' }, { id: '2', title: '위임장', state: 'draft' }];
  const pick = (task) => H.filterDocs(rows, { chip: 'all', task, agency: 'all' }, '', (r) => L.taskOf('doc:' + r.id), () => '').map((r) => r.id);
  assert.deepEqual(pick('etc'), ['1']);
  assert.deepEqual(pick('guide:a'), ['2']);
  assert.deepEqual(pick('all'), ['1', '2']);
});

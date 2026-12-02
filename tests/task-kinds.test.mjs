import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const R = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const K = (await import('../task-kinds.js')).default;
globalThis.TaskKinds = K;
const plans = { x: { id: 'x', title: '특허 출원', text: '# 특허 출원\n상태: 진행\n' }, y: { id: 'y', title: '임대차 소송', text: '# 임대차 소송\n' } };
globalThis.TaskHomeHost = { plans: () => plans, alerts: () => [], today: () => '2026-12-02', saveCard: (id, card) => { plans[id].card = card; return true; } };
const T = (await import('../task-home.js')).default;
const C = (await import('../task-card.js')).default;

test('과제 종류: 제목으로 추정하고 겹치는 낱말은 구체적인 종류가 먼저다', () => {
  assert.deepEqual(K.TYPES, ['일반', '특허·상표', '소송', '행정·민원', '거래·계약', '세무·회계']);
  assert.equal(K.infer('특허 출원 - Openhash Architecture'), '특허·상표');
  assert.equal(K.infer('특허 침해 소송'), '특허·상표');
  assert.equal(K.infer('부가세 신고'), '세무·회계');
  assert.equal(K.infer('임대 계약 갱신'), '거래·계약');
  assert.equal(K.infer('무릎 치료'), '일반');
  assert.equal(K.resolve('소송', '특허 출원').label, '소송', '직접 고른 종류가 추정보다 우선');
});

test('종류마다 식별 카드 항목·추천 할 일·서류·단계·결과가 있고, 서로 섞이지 않는다', () => {
  for (const t of K.TYPES.slice(1)) {
    const p = K.PROFILES[t];
    for (const f of ['ids', 'todos', 'events', 'docs', 'stages', 'results']) assert.ok(p[f].length > 0, t + ' ' + f);
    assert.ok(p.todos.every((x) => x.length <= 24), t + ': 추천 할 일은 기한 이름 칸(24자)에 들어가야 한다');
    assert.ok(p.ids.every((x) => ['appno', 'caseno', 'rcptno', 'party', 'addr'].includes(x[0])), t);
  }
  const kinds = (t) => K.PROFILES[t].ids.map((x) => x[0]);
  assert.ok(kinds('특허·상표').includes('appno') && !kinds('특허·상표').includes('caseno'));
  assert.ok(kinds('소송').includes('caseno') && !kinds('소송').includes('appno'));
});

test('과제 상세: 특허 출원에는 특허 항목이, 소송에는 소송 항목이 보인다', () => {
  assert.equal(T.kindOf('guide:x').label, '특허·상표');
  const sub = T.subbarHtml('guide:x', 'todo', 'guide');
  assert.ok(sub.includes('명세서·청구범위 초안 작성') && !sub.includes('변론기일 확인'));
  assert.ok(sub.includes('data-act="todo-new"') && sub.includes('data-act="mail-new"') && sub.includes('data-act="doc-new"'));
  assert.ok(T.subbarHtml('guide:x', 'log', 'guide').includes('출원서를 제출함'));
  assert.ok(T.subbarHtml('guide:x', 'docs', 'guide').includes('data-name="특허출원서"'));
  assert.ok(!T.subbarHtml('guide:x', 'todo', 'done').includes('tpl') && !T.subbarHtml('guide:x', 'todo', 'done').includes('todo-new'), '끝난 과제에는 새 할 일이 없다');
  const card = C.html('guide:x');
  assert.ok(card.includes('출원번호') && !card.includes('사건번호'));
  assert.ok(card.includes('자동(제목으로 추정: 특허·상표)'));
  assert.ok(T.kindInfoHtml('guide:x').includes('등록 · 거절 · 취하 · 포기'));
  assert.equal(T.kindOf('guide:y').label, '소송');
  const card2 = C.html('guide:y');
  assert.ok(card2.includes('사건번호') && !card2.includes('출원번호'));
});

test('종류를 직접 고르면 카드에 저장되고 화면 내용이 바뀐다', () => {
  let repainted = 0;
  const sel = { getAttribute: (n) => (n === 'data-cardf' ? 'type' : null), value: '거래·계약', closest: () => ({ getAttribute: () => 'guide:x' }) };
  assert.equal(C.onKind(sel, () => repainted++), true);
  assert.equal(repainted, 1);
  assert.equal(plans.x.card.type, '거래·계약');
  assert.equal(T.kindOf('guide:x').label, '거래·계약');
  assert.ok(T.subbarHtml('guide:x', 'todo', 'guide').includes('계약서 검토'));
});

test('계획서에 할 일·기한 추가: 마지막 할 일 뒤에, 없으면 "## 할 일" 절에', () => {
  const add = T._pure.addTodo;
  assert.equal(add('# 제목\n- [ ] 가\n- [x] 나\n## 기록\n- 2026-12-01 메모', '다', '2026-12-10'), '# 제목\n- [ ] 가\n- [x] 나\n- [ ] 다 | 2026-12-10\n## 기록\n- 2026-12-01 메모');
  assert.equal(add('# 제목\n## 할 일\n\n## 기록\n- x', '가', ''), '# 제목\n## 할 일\n- [ ] 가\n\n## 기록\n- x');
  assert.equal(add('# 제목', '가|나', '2026-12-10'), '# 제목\n\n## 할 일\n- [ ] 가 나 | 2026-12-10\n');
  const todos = T._pure.todosOf(add('# 제목', '보정서 제출', '2026-12-10'));
  assert.deepEqual(todos.map((t) => [t.name, t.due, t.done]), [['보정서 제출', '2026-12-10', false]]);
});

test('연결: 카탈로그는 desktop.html 에서 task-card.js 보다 먼저 읽고 중계 목록에 있다. 기한은 머리 오른쪽 위 드롭다운이다', () => {
  const h = R('desktop.html');
  assert.ok(h.indexOf('src="task-kinds.js?v=') > 0 && h.indexOf('src="task-kinds.js?v=') < h.indexOf('src="task-card.js?v='));
  assert.ok(R('ops/naviweb-proxy/mail-paths.js').includes('"task-kinds.js"'));
  assert.ok(!R('task-home.js').includes('<aside class="tk-side">') && !R('case-ui.js').includes('<aside class="tk-side">'), '오른쪽 열은 없다');
  assert.ok(R('task-home.js').includes('data-act="due-toggle"') && R('case-ui.js').includes('T.dueMenuHtml('));
  assert.ok(R('case-ui.js').includes('T.subbarHtml(key, dtab,') && R('task-home.js').includes('subbarHtml(key, tab, kind)'));
});

test('과제 종류 단추와 슬라이드 패널: 종류마다 추가 일시와 하위 메뉴 내용이 있고, 전체 목록 페이지가 있다', () => {
  const head = T.hdrToolsHtml('guide:y', '');
  assert.ok(head.includes('data-act="kinds-open"') && head.includes('data-cur="소송"'));
  const list = K.listHtml('특허·상표', false);
  for (const t of K.TYPES) {
    assert.ok(list.includes('<b>' + t + '</b>'), t);
    assert.match(K.PROFILES[t].added, /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/, t + ' 추가 일시');
  }
  assert.ok(list.includes('추가 2026-12-02') && list.includes('식별 카드 · 항목') && list.includes('계획·결과 · 결과') && list.includes('<details class="tkk-item" open><summary><b>특허·상표</b>'));
  assert.ok(!list.includes('<details class="tkk-item" open><summary><b>소송</b>'));
  const page = R('task-kinds.html');
  assert.ok(page.includes('id="tk-kinds-list"') && page.includes('src="task-kinds.js"') && !/<script>[^<]/.test(page), '인라인 스크립트 없이 카탈로그로 그린다');
  assert.ok(R('ops/naviweb-proxy/mail-paths.js').includes('"task-kinds.html"'));
  assert.ok(R('task-kinds.js').includes('href="/task-kinds.html"'));
  assert.ok(R('case-ui.js').includes('T.hdrToolsHtml(key, dueBtn)'));
});

test('메일과 서류는 별도 탭이다: 탭 둘, 탭마다 자기 목록·새로 만들기·안내', () => {
  assert.ok(R('task-home.js').includes("['mail', '메일'], ['docs', '서류']") && !R('task-home.js').includes("'메일·서류'], ['card'"));
  assert.ok(R('case-ui.js').includes("['mail', '메일'], ['docs', '서류']") && R('case-ui.js').includes("dtab === 'mail' || dtab === 'docs'"));
  const mail = T.subbarHtml('guide:x', 'mail', 'guide'), docs = T.subbarHtml('guide:x', 'docs', 'guide'), todo = T.subbarHtml('guide:x', 'todo', 'guide');
  assert.ok(mail.includes('data-act="mail-new"') && !mail.includes('data-act="doc-new"') && mail.includes('만든 메일은'));
  assert.ok(docs.includes('data-act="doc-new"') && !docs.includes('data-act="mail-new"') && docs.includes('만든 서류는') && docs.includes('tk-hint-chip'));
  assert.ok(todo.includes('data-act="mail-new"') && todo.includes('data-act="doc-new"'));
});

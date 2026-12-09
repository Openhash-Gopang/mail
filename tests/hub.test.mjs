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
test('머리글: 탭 셋 아래에 탭별 검색창이 있고, 만들기·보관함 단추는 해당 탭에만 있다', () => {
  const acts = (tab) => [...H.headerHtml(tab).matchAll(/data-hub-act="([^"]+)"/g)].map((m) => m[1]).filter((a) => !a.startsWith('tab-'));
  assert.deepEqual(acts('tasks'), ['notif', 'sim', 'plan-db', 'new-task']);
  assert.deepEqual(acts('mail'), ['contacts', 'sim', 'new-mail', 'new-campaign']);
  assert.deepEqual(acts('docs'), ['forms', 'sim', 'new-doc', 'othersite']);
  for (const tab of ['tasks', 'mail', 'docs']) {
    const h = H.headerHtml(tab);
    assert.equal((h.match(/role="tab"/g) || []).length, 3);
    assert.ok(h.includes('aria-selected="true" data-hub-act="tab-' + tab + '"') && !h.includes('<h1'));
    assert.ok(h.indexOf('hub-search') > h.lastIndexOf('role="tab"'), '검색창은 탭 아래');
    for (const k of ['field', 'text', 'from', 'to']) assert.ok(h.includes('data-hubq="' + tab + '" data-k="' + k + '"'), tab + ' ' + k);
    for (const f of H.FIELDS[tab]) assert.ok(h.includes('value="' + f[0] + '"'), f[0]);
  }
  assert.ok(H.headerHtml('tasks').includes('data-k="basis"') && !H.headerHtml('mail').includes('data-k="basis"'));
});

test('검색 조건: 항목·검색어·날짜 범위', () => {
  const rec = { fields: { subject: 'Account Suspend', from: 'supportgithub.com', to: '' }, date: '2026-11-29' };
  const q = (o) => H.match(Object.assign({ text: '', field: 'all', from: '', to: '', basis: 'due' }, o), rec);
  assert.equal(q({}), true);
  assert.equal(q({ text: 'suspend' }), true);
  assert.equal(q({ text: 'suspend', field: 'from' }), false);
  assert.equal(q({ text: 'support@github.com', field: 'from' }), true, '서버가 기호를 뺀 주소도 찾는다');
  assert.equal(q({ text: 'github', field: 'to' }), false);
  assert.equal(q({ text: '@', field: 'to' }), false);
  assert.equal(q({ from: '2026-11-29', to: '2026-11-29' }), true);
  assert.equal(q({ from: '2026-11-30' }), false);
  assert.equal(q({ to: '2026-11-28' }), false);
  const task = { fields: { title: '복구' }, dates: { due: ['2099-01-01'], event: ['2026-11-29', ''] } };
  assert.equal(H.match({ text: '', from: '2026-11-01', to: '2026-11-30', basis: 'event' }, task), true);
  assert.equal(H.match({ text: '', from: '2026-11-01', to: '2026-11-30', basis: 'due' }, task), false);
  assert.equal(H.match({ text: '', from: '2000-01-01', basis: 'due' }, { fields: {}, dates: { due: [''] } }), false, '날짜가 없으면 기간 검색에서 빠진다');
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

test('계획서 DB: 계획서 카드는 단계 표(순번·사이트·행위·서류·주체)와 새 과제 단추를 보이고, 오래된 계획서는 다시 확인하라고 알린다', () => {
  const p = { title: '민사 소송', agency: '대법원', version: 2, verified_at: '2026-12-01', needs_recheck: true, steps: [
    { seq: 1, actor: 'helper', action: '등본 발급', site: '정부24', kind: '발급', docs_out: ['주민등록등본'] },
    { seq: 2, actor: 'helper', action: '소장 작성 후 첨부', site: '전자소송', kind: '첨부', after: [1], docs_in: ['주민등록등본'], docs_out: ['소장'] },
    { actor: 'user', action: '수수료 납부' }] };
  const h = H.planCardHtml(p, 0);
  for (const x of ['민사 소송', '제2판', '정부24', '전자소송', '주민등록등본', '선행 1', '나비 AI', '사람', '공식 출처를 다시 확인', 'data-pdb-use="0"']) assert.ok(h.includes(x), x);
  assert.ok(!H.planCardHtml({ ...p, needs_recheck: false }, 0).includes('다시 확인'));
  assert.ok(H.planCardHtml({ title: '<b>x</b>', steps: [] }, 1).includes('&lt;b&gt;x'), '제목은 이스케이프');
});

test('예시: 제목 "일머리" 오른쪽에 예시 단추가 있고, 머리글 단추 줄에서는 빠졌다', async () => {
  const fs = await import('node:fs');
  const hub = fs.readFileSync(new URL('../hub.js', import.meta.url), 'utf8');
  const pt = fs.readFileSync(new URL('../naviweb-pagetitle.js', import.meta.url), 'utf8');
  const css = fs.readFileSync(new URL('../naviweb-theme.css', import.meta.url), 'utf8');
  assert.ok(!/data-hub-act="example"/.test(hub), '머리글 단추 줄에는 예시가 없다');
  assert.match(pt, /nw-pt-ex/); assert.match(pt, /id !== 'guidenav'/); assert.match(pt, /Hub\.openExample\(\)/);
  assert.match(css, /#nw-pt \.nw-pt-ex\{/);
  assert.match(hub, /act === 'example'\) openExample\(/);
});

test('예시: 12가지 시나리오(식당 창업 + 새 11가지)가 목록·파일·엔진에 모두 있고 형식이 맞다', async () => {
  const fs = await import('node:fs');
  const hub = fs.readFileSync(new URL('../hub.js', import.meta.url), 'utf8');
  const list = H.EXAMPLES;
  const names = ['식당 창업', '민사 압류 소송', '진료 및 치료', '세무 고객', '특허 출원', '도시 재개발', '결혼 준비', '주택 구매와 이사', '생일 장보기', '고교 1년생 전공·입시', '고교 2년생 수학 성적 향상', '영어 어학연수'];
  assert.deepEqual(list.map(x => x.name), names);
  assert.match(hub, /EXAMPLE_SRC = 'manual\/ilmeori-example\.html/);
  const eng = fs.readFileSync(new URL('../manual/ilmeori-example.html', import.meta.url), 'utf8');
  assert.match(eng, /naviAnimH/); assert.match(eng, /ilmeori-sc-/);
  const h = +/\.stage\{[^}]*height:(\d+)px/.exec(eng)[1];
  assert.ok(h > 560, '세로 폭은 이전 애니메이션(560px)보다 길어야 한다: ' + h);
  for (const x of list) {
    assert.match(x.id, /^[a-z0-9-]{1,40}$/); assert.ok(x.say.length >= 2, x.id + ' 말해 보기 예');
    const w = {}; new Function('window', fs.readFileSync(new URL('../manual/ilmeori-sc-' + x.id + '.js', import.meta.url), 'utf8'))(w);
    const sc = w.ILM_SC[x.id]; assert.ok(sc, x.id);
    assert.equal(sc.name === x.name || x.name.startsWith(sc.name.slice(0, 2)), true, x.id + ' 이름');
    for (const k of ['title', 'lead', 'pgs', 'note', 'fin']) assert.ok(sc[k] && sc[k].length, x.id + ' ' + k);
    assert.equal(sc.lock.length, 4, x.id + ' lock');
    assert.ok(sc.T.length >= 7, x.id + ' 작업 수 ' + sc.T.length);
    assert.ok(sc.T.some(t => t.chg), x.id + ' 계획과 실제의 차이(chg) 한 곳 이상');
    sc.T.forEach((t, i) => {
      for (const k of ['g', 't', 'site', 'who', 'pre', 'i', 'o', 'd', 'a']) assert.ok(typeof t[k] === 'string' && t[k].length, x.id + '#' + i + ' ' + k);
      assert.ok(t.f.length >= 3 && t.f.every(p => p.length === 2 && p[0] && p[1]), x.id + '#' + i + ' f');
      assert.ok(t.r.length >= 2, x.id + '#' + i + ' r');
      assert.ok(sc.BLK[t.g], x.id + '#' + i + ' 묶음 ' + t.g);
    });
    for (const k of Object.keys(sc.BLK)) assert.ok(sc.BLK[k][2] < sc.SEC.length, x.id + ' 구역 ' + k);
  }
  assert.equal(JSON.stringify(list.find(x => x.id === 'restaurant')).length > 0, true);
});

test('예시: 식당 창업 시나리오는 13개 작업을 그대로 가진다', async () => {
  const fs = await import('node:fs');
  const ex = fs.readFileSync(new URL('../manual/ilmeori-sc-restaurant.js', import.meta.url), 'utf8');
  assert.equal((ex.match(/\{ g: '/g) || []).length, 13);
  for (const t of ['매출·수익 목표', '초기 자본금', '가게 위치', '인구 조사', '소득 조사', '임대차 계약', '사업자 등록', '세무사 AI·회계사 AI·변호사 AI 선정', '재무제표', '특허 출원', '상표 출원', '직원 채용', '위생 인허가']) assert.ok(ex.includes(t), t);
});

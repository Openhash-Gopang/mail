import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const C = (await import('../task-card.js')).default;
const R = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');

function memory() { const m = new Map(); globalThis.localStorage = { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); } }; }

test('식별 카드: 값마다 확인한 곳이 있어야 하고, 같은 번호는 두 번 적지 않는다', () => {
  assert.match(C.add(null, 'appno', '10-2026-0012345', '').error, /확인한 값/);
  const r = C.add(null, 'appno', ' 10-2026-0012345 ', 'receipt', 5);
  assert.deepEqual(r.card.items, [{ kind: 'appno', value: '10-2026-0012345', source: 'receipt', at: 5 }]);
  assert.match(C.add(r.card, 'appno', '1020260012345', 'user').error, /이미/);
  assert.match(C.add(r.card, 'caseno', '가나', 'user').error, /번호/);
  assert.equal(C.add(r.card, 'caseno', '2026가단12345', 'notice').card.items.length, 2);
  assert.equal(r.card.items.length, 1);   // 원래 카드는 바뀌지 않는다
});

test('식별 카드: 메일 주소는 한 개의 온전한 주소만, 주민등록번호 꼴은 거부한다(출원번호는 받는다)', () => {
  assert.ok(C.add(null, 'addr', '@kipo.go.kr', 'user').error);
  assert.ok(C.add(null, 'addr', 'a@b.kr, c@d.kr', 'user').error);
  assert.equal(C.add(null, 'addr', 'Notice@KIPO.go.kr', 'notice').card.items[0].value, 'notice@kipo.go.kr');
  for (const v of ['900101-1234567', '9001011234567', '주민 850315 - 2345678']) assert.match(C.add(null, 'party', v, 'user').error, /주민등록번호/, v);
  for (const v of ['10-2026-0012345', '1020260012345', '40-2026-1234567']) assert.ok(C.add(null, 'appno', v, 'user').card, v);
});

test('식별 카드: 알 수 없는 값은 읽을 때 버리고, 같은 번호·주소가 있는 다른 과제를 알려 준다', () => {
  assert.deepEqual(C.clean('깨진 글'), { type: '일반', items: [] });
  assert.equal(C.clean({ type: '?', items: [{ kind: 'x', value: '1', source: 'user' }, { kind: 'appno', value: '12345', source: 'ai' }] }).items.length, 0);
  const cards = { 'guide:a': { items: [{ kind: 'appno', value: '10-2026-0012345', source: 'user' }, { kind: 'addr', value: 'n@kipo.go.kr', source: 'user' }] },
    'case:b': { items: [{ kind: 'rcptno', value: '1020260012345', source: 'user' }, { kind: 'addr', value: 'n@kipo.go.kr', source: 'notice' }] } };
  assert.deepEqual(C.sharedWith(cards, 'guide:a', cards['guide:a'].items[0]), ['case:b']);
  assert.deepEqual(C.sharedWith(cards, 'guide:a', cards['guide:a'].items[1]), ['case:b']);
  assert.deepEqual(C.sharedWith(cards, 'guide:a', { kind: 'party', value: '특허청', source: 'user' }), []);
});

test('식별 카드 보관: 계획서 과제는 계획서에, 업무는 이 브라우저에 둔다. 화면은 값을 이스케이프한다', () => {
  memory();
  const plans = { g1: { id: 'g1', title: 't', text: '# 과제: t' } };
  globalThis.TaskHomeHost = { plans: () => plans, saveCard: (id, card) => { plans[id].card = card; return true; } };
  assert.ok(C.put('guide:g1', C.add(null, 'party', '<img src=x>', 'user').card));
  assert.equal(plans.g1.card.items.length, 1);
  assert.equal(localStorage.getItem(C._KEY), null);
  assert.ok(C.put('case:c1', C.add(null, 'caseno', '2026가단1', 'user').card));
  assert.equal(C.get('case:c1').items.length, 1);
  assert.equal(C.put('etc', {}), false);   // 기타에는 카드가 없다
  assert.ok(C.html('guide:g1').includes('&lt;img src=x&gt;') && !C.html('guide:g1').includes('<img'));
  delete globalThis.TaskHomeHost;
});

test('식별 카드 연결: 두 과제 상세에 탭이 있고, PDV 에는 계획서 항목의 text 칸에 함께 보관한다. AI 지시문에는 넣지 않는다', () => {
  const h = R('desktop.html');
  assert.ok(h.includes('src="task-card.js?v=') && h.includes('saveCard: (id, card) =>'));
  assert.ok(h.includes('...(p.card ? { text: JSON.stringify(p.card) } : {})') && h.includes("body: '', text: '', subject:"));
  assert.ok(R('task-home.js').includes("['card', '식별 카드']") && R('case-ui.js').includes("['card', '식별 카드']"));
  assert.ok(!/p\.card[^;\n]*(spText|_orgSend|kmailApi)/.test(h));
  assert.ok(R('ops/naviweb-proxy/mail-paths.js').includes('"task-card.js"'));
});

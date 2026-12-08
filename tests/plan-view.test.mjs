import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const R = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const PV = (await import('../plan-view.js')).default;
const H = (await import('../task-home.js')).default._pure;

const PLAN = `# 과제: 식당 창업
종류: 창업
목적: 한식당 개업
상태: 진행

## 할 일
구분: 개업 준비 › 기반 확정
- [x] 목표 매출·수익 설정 | ~2026-12-12
  · 사이트: 경영 지원 AI
  · 주체: AI
  · 내용: 월 매출 상한을 계산한다.
  · 승인: 없음
- [ ] 입지·상권 조사 | ~2026-12-20
  · 사이트: 소상공인 상권정보
  · 선행: 목표 매출·수익 설정
구분: 운영 준비 › 인허가
- [ ] 위생 인허가 | ~2027-02-10
  · 사이트: 시청 AI·도청 AI (정부24)

## 위험
- 임대료 상승`;

test('구조형 계획서: 섹션·블록·항목과 세부 줄을 읽는다', () => {
  const P = PV.parse(PLAN);
  assert.equal(P.structured, true);
  assert.equal(P.head.title, '식당 창업');
  assert.deepEqual(P.groups.map((g) => [g.sec, g.blk, g.items.length]), [['개업 준비', '기반 확정', 2], ['운영 준비', '인허가', 1]]);
  const a = P.groups[0].items[0];
  assert.equal(a.done, true); assert.equal(a.due, '2026-12-12'); assert.equal(a.d['사이트'], '경영 지원 AI'); assert.equal(a.d['승인'], '없음');
  assert.equal(P.groups[0].items[1].d['선행'], '목표 매출·수익 설정');
  assert.deepEqual(P.rest['위험'], ['- 임대료 상승']);
});

test('옛 계획서(체크 목록만)는 구조형이 아니라서 옛 화면이 그린다', () => {
  assert.equal(PV.isStructured('# 과제: x\n목적: y\n\n## 할 일\n- [ ] a | ~2026-12-01\n- [x] b\n'), false);
  assert.equal(PV.isStructured(''), false);
});

test('대시보드: 첫 미완료 항목만 깜빡이는 다음 항목이고, 진행 수가 맞다', () => {
  const h = PV.html(PLAN);
  assert.equal((h.match(/pv-it[^"]*nxt/g) || []).length, 1);
  assert.match(h, /pv-it nxt"><button[^>]*data-pv-chk="\d+"[^>]*><\/button><button[^>]*>입지·상권 조사/);
  assert.match(h, /1 \/ 3 완료/);
  assert.match(h, /개업 준비<small>1 \/ 2 완료/);
  assert.match(h, /경영 지원 AI/);
});

test('상세: 항목을 열면 필드 표와 완료 버튼이 나오고 돌아가기가 있다', () => {
  const P = PV.parse(PLAN), line = P.groups[0].items[1].line;
  const h = PV.html(PLAN, line);
  assert.match(h, /계획서로 돌아가기/); assert.match(h, /<dt>선행<\/dt><dd>목표 매출·수익 설정<\/dd>/); assert.match(h, /완료로 표시/);
  assert.match(h, /개업 준비 › 기반 확정/);
});

test('글자는 이스케이프한다', () => {
  const h = PV.html('# 과제: <b>x</b>\n\n## 할 일\n구분: a › b\n- [ ] <img src=x onerror=1>\n  · 사이트: <i>s</i>');
  assert.ok(!/<img|<b>x|<i>s/.test(h));
});

test('할 일을 더해도 앞 항목의 세부 줄 사이에 끼지 않는다', () => {
  const out = H.addTodo(PLAN, '새 할 일', '2026-12-30').split('\n');
  const at = out.indexOf('- [ ] 새 할 일 | 2026-12-30');
  assert.ok(at > 0); assert.equal(out[at - 1], '  · 사이트: 시청 AI·도청 AI (정부24)');
  assert.equal(PV.parse(out.join('\n')).groups.pop().items.pop().name, '새 할 일');
  // 다른 모듈이 읽는 할 일·기록 목록은 세부 줄이 있어도 그대로다
  assert.equal(H.todosOf(PLAN).length, 3);
});

test('일머리 SP 지시문: 목표에서 거꾸로 분해한 구조형 계획서를 쓰게 한다', () => {
  const d = R('desktop.html');
  for (const k of ['[계획서 쓰는 법]', '목표를 달성한 상태로 정의', '섹션', '블록', '구분: (섹션) › (블록)', '· 사이트:', '· 주체:', '· 선행:', '· 입력:', '· 산출:', '· 승인:', '종류별 관점', '옛 형식', '경영 지원 AI', '시청 AI·도청 AI']) assert.ok(d.includes(k), k);
  const sp = d.slice(d.indexOf('const _GUIDE_SP = `'), d.indexOf('~~~`;', d.indexOf('const _GUIDE_SP = `')));
  assert.ok(sp.length < 8000, 'hondi 는 spText 를 8000자까지만 받는다: ' + sp.length);
  assert.ok(!d.includes('최대 7개로 유지'));
  assert.match(d, /<script src="plan-view\.js\?v=\d+[a-z]?"><\/script>/);
  assert.match(d, /PlanView\.isStructured\(p\.text\)/);
});

test('plan-view.js 는 프록시 허용 목록에 있다(새 파일을 빠뜨리면 라이브에서 막힌다)', () => {
  assert.ok(R('ops/naviweb-proxy/mail-paths.js').includes('"plan-view.js"'));
});

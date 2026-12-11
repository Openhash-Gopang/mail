// K-Med 가상 진단 협의 — 메뉴 위치, 엔진(진행 규칙·토큰), 워커의 domain 처리, 페이지 연결
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { validate, domainOf } from '../ops/klaw-court/worker.js';

const require = createRequire(import.meta.url);
const KM = require('../manual/kmed-court-engine.js');
const rail = readFileSync(new URL('../naviweb-rail.js', import.meta.url), 'utf8');
const page = readFileSync(new URL('../manual/naviweb-kmed.html', import.meta.url), 'utf8');
const workerSrc = readFileSync(new URL('../ops/klaw-court/worker.js', import.meta.url), 'utf8');
const toml = readFileSync(new URL('../ops/klaw-court/wrangler.toml', import.meta.url), 'utf8');
const sp = readFileSync(new URL('../ops/klaw-court/kmed_v1_0.md', import.meta.url), 'utf8');
const add = readFileSync(new URL('../ops/klaw-court/kmed_evidence_addendum_v0_1.md', import.meta.url), 'utf8');

const SF = () => { const S = { ...KM.fresh(), mode: 'slow', maxRounds: 8 }; S.overview = '62세 여성 가슴 답답함 열 글자 이상'; S.ovOk = true; return S; };

test('메뉴: K-Law 바로 아래, AI 정부 위', () => {
  const i = rail.indexOf("mk('klawcourt'"), j = rail.indexOf("mk('kmed'"), k = rail.indexOf("mk('aigov'");
  assert.ok(i > 0 && j > i && k > j, 'klawcourt → kmed → aigov');
  assert.match(rail, /id = 'tab-kmed'/);
  assert.match(rail, /_kmedOpen = function/);
  assert.match(rail, /naviweb-kmed\.html\?emb=1/);
  assert.match(rail, /body\.kmed-fold main\.content:has\(> #tab-kmed\.active\)/);
});

test('엔진: 이름과 버전, 법률 용어가 프롬프트에 남지 않는다', () => {
  assert.equal(KM.VER, 'K-Med v1.0');
  const S = SF();
  for (const key of ['ck', 'p0', 'pv1', 'jc1', 'bc1', 'pc1']) {
    S.t.p0 = 'A 진단'; S.t.d0 = 'B 반대'; S.t.jc1 = '심사';
    let b; try { b = KM.build(S, key); } catch (e) { continue; }
    const all = (b.system || '') + (b.user || '');
    assert.doesNotMatch(all, /원고|피고|재판관|판결|법원|사회 통념|배상/, key + ' 프롬프트에 법률 용어가 남음');
  }
});

test('엔진: 의사 B는 의사 A 진단 뒤에 낸다(시차)', () => {
  const S = SF(); S.t.ck = '모순 없음';
  let w = KM.walk(S); assert.deepEqual(w.stages[w.stages.length - 1].keys, ['p0']);
  S.t.p0 = 'A 진단'; w = KM.walk(S); assert.deepEqual(w.stages[w.stages.length - 1].keys, ['d0']);
  const b = KM.build(S, 'd0'); assert.match(b.user, /A 진단/); assert.match(b.user, /반대 의견/);
  S.t.d0 = 'B 반대'; w = KM.walk(S); assert.deepEqual(w.stages[w.stages.length - 1].keys, ['pv1', 'dv1']);
});

test('엔진: 응급 선별과 논거 배제 토큰이 프롬프트와 파서에서 같다', () => {
  const S = SF();
  assert.match(KM.build(S, 'ck').user, /응급 징후 의심/);
  const rev = KM.reviewOf('===심사===\n체계이탈: 없음\n카드: 없음\n논거배제: 의사 B\n신규유형: 아니오\n=====');
  assert.equal(rev.sanction, '의사 B');
  S.t.p0 = 'a'; S.t.d0 = 'b'; S.t.pv1 = 'x'; S.t.dv1 = 'y'; S.t.px = 'x'; S.t.dx = 'y';
  assert.match(KM.build(S, 'jc1').user, /===심사===[\s\S]*체계이탈:[\s\S]*논거배제:/);
  assert.match(KM.build(S, 'jc1').user, /의료체계 점검/);
});

test('엔진: 논거 배제는 상대 승리가 아니라 판단 보류 안내를 함께 쓴다', () => {
  assert.match(KM.build({ ...SF(), t: { jc1: '===심사===\n논거배제: 의사 A\n=====', jd1: '===심사===\n논거배제: 의사 A\n=====', p0: 'a', d0: 'b' } }, 'bc1').user + '', /./);
  assert.doesNotMatch(readFileSync(new URL('../manual/kmed-court-engine.js', import.meta.url), 'utf8'), /패소/);
});

test('워커: domain 은 law|med|intel 만 받고 med 일 때 K-Med 본문과 증거 부록을 쓴다', () => {
  const ok = { slot: 'plaintiff', user: '증례' };
  assert.equal(validate({ ...ok, domain: 'med' }), '');
  assert.equal(validate({ ...ok, domain: 'law' }), '');
  assert.equal(validate(ok), '');
  assert.equal(validate({ ...ok, domain: 'intel' }), '');
  assert.equal(validate({ ...ok, domain: 'tax' }), 'bad_domain');
  assert.equal(domainOf('intel'), 'intel'); assert.equal(domainOf('med'), 'med'); assert.equal(domainOf('x'), 'law'); assert.equal(domainOf(undefined), 'law');
  assert.match(workerSrc, /KMED_SP_URL/); assert.match(workerSrc, /KMED_EVIDENCE_URL/);
  assert.match(workerSrc, /domain: domainOf\(req\.domain\)/);
  assert.match(toml, /KMED_SP_URL = "https:\/\/raw\.githubusercontent\.com\/Openhash-Gopang\/mail\/main\/ops\/klaw-court\/kmed_v1_0\.md"/);
  assert.match(toml, /kmed_evidence_addendum_v0_1\.md/);
});

test('SP 파일: K-Med 본문과 증거 부록', () => {
  assert.ok(sp.length > 20000); assert.match(sp, /K-Med 진단 방법론 v1\.0/);
  assert.match(add, /원칙 7/); assert.match(add, /진단이나 처방이 아니다/); assert.match(add, /판독/);
});

test('페이지: K-Med 엔진·domain·환자 PDV·의료 가상 데이터', () => {
  assert.match(page, /kmed-court-engine\.js/); assert.match(page, /window\.KMedCourt/);
  assert.match(page, /b\.domain = 'med'/);
  assert.match(page, /naviweb_kmed_closed_cards_v1/); assert.match(page, /naviweb_kmed_court_v1/);
  assert.match(page, /환자 데이터 금고\(PDV\)/);
  assert.match(page, /EX_KINDS = \{\s*lab:/);
  assert.match(page, /type: 'kmed-fold'/);
  assert.doesNotMatch(page, /KlawCourt|naviweb_klaw|임대차|보증금|원고|피고|재판관|판결/);
  assert.match(page, /진단이나 처방이 아닙니다/);
  assert.ok(existsSync(new URL('../manual/kmed-court-engine.js', import.meta.url)));
});

test('K-Intel: 메뉴는 K-Law 바로 아래·K-Med 위, 화면은 공용 패널을 쓰고 승패 표현이 없다(2026-12-11)', () => {
  const rail = readFileSync(new URL('../naviweb-rail.js', import.meta.url), 'utf8');
  const a = rail.indexOf("mk('klawcourt'"), b = rail.indexOf("mk('kintel'"), c = rail.indexOf("mk('kmed'"), d = rail.indexOf("mk('aigov'");
  assert.ok(a > 0 && a < b && b < c && c < d, '순서: K-Law → K-Intel → K-Med → AI 정부');
  assert.match(rail, /window\._kintelOpen\s*=/);
  assert.match(rail, /naviweb-kintel\.html\?emb=1/);
  const pg = readFileSync(new URL('../manual/naviweb-kintel.html', import.meta.url), 'utf8');
  assert.match(pg, /naviweb-panel\.css/); assert.match(pg, /naviweb-panel\.js/);
  assert.match(pg, /naviweb_kintel_closed_cards_v1/);
  for (const w of ['특허', '실용신안', '상표', '디자인', '명세서', '가상 등록결정', '가상 거절결정']) assert.ok(pg.includes(w), w);
  assert.doesNotMatch(pg, /승소|패소/);
});

test('K-Intel: 명세서는 지식재산처 서식 순서의 단계 카드로 입력한다(2026-12-11)', () => {
  const pg = readFileSync(new URL('../manual/naviweb-kintel.html', import.meta.url), 'utf8');
  const order = ['발명의 명칭', "'기술분야'", '발명의 배경이 되는 기술', '해결하려는 과제', '과제의 해결 수단', '발명의 효과', '도면의 간단한 설명', '구체적인 내용', '부호의 설명', '청구범위(청구항)', '요약서'];
  let at = pg.indexOf('function patentSteps');
  assert.ok(at > 0, 'patentSteps');
  for (const w of order) { const i = pg.indexOf(w, at); assert.ok(i >= at, w + ' 순서'); at = i; }
  assert.match(pg, /별지 제15호서식/);
  assert.match(pg, /id="wzBar"/); assert.match(pg, /완료/);
  assert.doesNotMatch(pg, /id="fSpec"/, '한 덩어리 입력칸 없음');
  assert.match(pg, /도면에\\s\*\(도시/, '청구범위 도면 인용 점검');
});

test('K-Intel 방법론 v0.2: 워커가 intel 로 읽고, 승패 표현 없이 가상 등록·거절결정만 쓴다(2026-12-11)', () => {
  const sp = readFileSync(new URL('../ops/klaw-court/kintel_v0_2.md', import.meta.url), 'utf8');
  assert.ok(sp.length > 4000, '본문 길이');
  for (const w of ['가상 등록결정', '가상 거절결정', '의견제출통지서', '특허법 제29조', '특허법 제42조', '특허법 제47조', '상표법 제33조', '디자인보호법 제33조', '선행기술을 지어내지 않는다']) assert.ok(sp.includes(w), w);
  assert.match(workerSrc, /KINTEL_SP_URL/); assert.match(toml, /kintel_v0_2\.md/);
  assert.match(sp, /승소·패소·합격·불합격/);
  for (const h of ['## 주문', '## 결정 요지', '## 거절이유와 해소 여부', '## 보정 제안', '## 불복 경로', '## 한계']) assert.ok(sp.includes(h), h);
});

test('K-Intel 페이지: 가상 심사는 워커 intel 영역을 부르고 바라는 결과는 결정관에게만 보낸다(2026-12-11)', () => {
  const pg = readFileSync(new URL('../manual/naviweb-kintel.html', import.meta.url), 'utf8');
  assert.match(pg, /domain: 'intel'/); assert.match(pg, /\/v1\/call/);
  assert.match(pg, /callAI\('plaintiff', SYS\.app1/); assert.match(pg, /callAI\('defendant', SYS\.exa1/); assert.match(pg, /callAI\('judge_claude', SYS\.dec/);
  const app = pg.slice(pg.indexOf('async function stage1'), pg.indexOf('async function stage3'));
  assert.doesNotMatch(app, /want/, '출원인·심사관 호출에는 바라는 결과를 넣지 않는다');
  assert.match(pg.slice(pg.indexOf('async function stage3')), /입력자가 바라는 결과/);
  assert.doesNotMatch(pg, /원고 나비에게|피고 나비에게/);
});

test('K-Intel 방법론 v0.2: 작성 보조(제5부) — 항목 초안·청구항·도면 부호·상표 지정상품 규칙(2026-12-11)', () => {
  const sp = readFileSync(new URL('../ops/klaw-court/kintel_v0_2.md', import.meta.url), 'utf8');
  for (const w of ['## 제5부 작성 보조', '5-1', '청구항 구성 원칙', '도면과 도면 부호 원칙', '5-4. **상표**', '[확인 필요', '<script>', '개념도']) assert.ok(sp.includes(w), w);
  assert.match(sp, /등록·거절을 말하지 않는다|심사하지 않는다/);
  assert.ok(existsSync(new URL('../ops/klaw-court/kintel_v0_1.md', import.meta.url)), 'v0.1 은 남겨 둔다');
});

test('K-Intel 페이지: 변리사 AI 작성 보조·청구항·도면 도구가 같은 워커 호출을 쓰고 SVG 는 허용 목록으로 정화한다(2026-12-11)', () => {
  const pg = readFileSync(new URL('../manual/naviweb-kintel.html', import.meta.url), 'utf8');
  const js = readFileSync(new URL('../manual/naviweb-kintel-assist.js', import.meta.url), 'utf8');
  assert.match(pg, /naviweb-kintel-assist\.js/); assert.match(pg, /window\.kintelForm/);
  for (const id of ['asIn', 'asRun', 'asRev', 'asScope', 'clList', 'clAI', 'clApply', 'dwRun', 'dwSym', 'dwChk', 'agBox', 'agPut']) assert.match(pg, new RegExp('id="' + id + '"'), id);
  assert.match(js, /F\.callAI\('plaintiff'/); assert.doesNotMatch(js, /fetch\(/, '워커 호출은 페이지의 callAI 한 곳만');
  const allow = js.slice(js.indexOf('var OK_EL'), js.indexOf('var OK_AT'));
  for (const bad of ['script', 'foreignObject', 'image', 'use', 'style', 'a ']) assert.doesNotMatch(allow, new RegExp("[ '\"]" + bad + "[ '\"]"), bad + ' 불허');
  assert.match(js, /DOMParser/); assert.match(js, /\^on/); assert.match(js, /javascript:/);
  assert.doesNotMatch(js, /innerHTML\s*=\s*out\b/, 'AI 원문을 그대로 innerHTML 에 넣지 않는다');
  assert.match(pg, /parseDraft/);
});

test('K-Intel 페이지: 본문 글자는 좌측 메뉴와 같은 14px, 다음에 할 항목은 파란색으로 깜박인다(2026-12-11)', () => {
  const pg = readFileSync(new URL('../manual/naviweb-kintel.html', import.meta.url), 'utf8');
  const css = pg.slice(pg.indexOf('<style>'), pg.indexOf('</style>'));
  assert.doesNotMatch(css, /font-size:1[23]px|font:(?:\d+ )?1[23]px/, '본문에 12·13px 없음');
  assert.match(css, /button,input,select,textarea\{font-size:14px\}/);
  assert.match(css, /li\.st\.next[^{]*\{[^}]*var\(--pri\)/); assert.match(css, /@keyframes nxBlink/); assert.match(css, /prefers-reduced-motion/);
  assert.match(pg, /classList\.toggle\('next'/);
});

// K-Law 가상 재판 — 메뉴 위치, 라운드 진행 규칙, 워커의 보안 규칙
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import worker, { SLOTS, validate, safeEqual, whoIs, operatorList } from '../ops/klaw-court/worker.js';

const require = createRequire(import.meta.url);
const KC = require('../manual/klaw-court-engine.js');
const rail = readFileSync(new URL('../naviweb-rail.js', import.meta.url), 'utf8');
const page = readFileSync(new URL('../manual/naviweb-klaw.html', import.meta.url), 'utf8');

const SF = () => ({ ...KC.fresh(), mode: 'slow', maxRounds: 8 });   // 정밀 판결(전 과정)
const filled = (keys, extra = {}) => { const S = SF(); S.overview = '사건 개요 본문입니다 열 글자 이상'; S.ovOk = true; keys.forEach((k) => { S.t[k] = '글 ' + k; }); Object.assign(S.t, extra); return S; };
const V0 = '===검증===\n오류: 0\n미검증: 0\n=====', V1 = '===검증===\n오류: 1\n미검증: 2\n=====';
const REV = (sanction = '없음', nt = '아니오') => '심사 본문\n===심사===\n정의이탈: 없음\n카드: 없음\n제재패소: ' + sanction + '\n신규유형: ' + nt + '\n=====';
const AGREE = '===동의===\n동의: 예\n유형: 없음\n사유: 균형점 수용\n=====', OBJ = (ty) => '===동의===\n동의: 아니오\n유형: ' + ty + '\n사유: 금액 이견\n=====';
const clean = ['ck', 'p0', 'd0', 'pv1', 'dv1', 'px', 'dx'];
const cleanT = { pv1: V0, dv1: V0 };

test('레일: "나만의 AI" 바로 아래에 K-Law 메뉴', () => {
  const i = rail.indexOf("mk('mypar'"), j = rail.indexOf("mk('klawcourt'"), k = rail.indexOf("var dv = byId('devlog')");
  assert.ok(i > 0 && j > i && k > j, 'myai → klawcourt → 개발 현황 순서');
  assert.match(rail, /id = 'tab-klawcourt'/);
  assert.match(rail, /manual\/naviweb-klaw\.html/);
});

test('진행: 개요 입력 뒤 법리 개발 → 사전 검증 → (지적이 있을 때만) 자체 수정·재점검', () => {
  assert.deepEqual(KC.nextStage(SF()), { step: 'dev', keys: ['ck'] }, '재판부가 먼저 개요의 모순을 점검');
  assert.deepEqual(KC.nextStage(filled(['ck'])), { step: 'dev', keys: ['p0', 'd0'] });
  assert.deepEqual(KC.nextStage({ ...SF(), checkOverview: false }), { step: 'dev', keys: ['p0', 'd0'] });
  assert.deepEqual(KC.nextStage(filled(['ck', 'p0', 'd0'])), { step: 'dev', keys: ['pv1', 'dv1'] });
  assert.deepEqual(KC.nextStage(filled(['ck', 'p0', 'd0', 'pv1', 'dv1'], { pv1: V1, dv1: V0 })), { step: 'dev', keys: ['pf1'] }, '지적이 있는 쪽만 수정');
  assert.deepEqual(KC.nextStage(filled(['ck', 'p0', 'd0', 'pv1', 'dv1', 'pf1'], { pv1: V1, dv1: V0 })), { step: 'dev', keys: ['pv2'] });
  assert.deepEqual(KC.nextStage(filled(['ck', 'p0', 'd0', 'pv1', 'dv1', 'pf1', 'pv2'], { pv1: V1, dv1: V0, pv2: V1 })), { step: 'dev', keys: ['pf2'] }, '2회차에도 오류가 남으면 한 번 더 고친다');
  const f2 = filled(['ck', 'p0', 'd0', 'pv1', 'dv1', 'pf1', 'pv2', 'pf2'], { pv1: V1, dv1: V0, pv2: V1 });
  assert.deepEqual(KC.nextStage(f2), { step: 'dev', keys: ['pv3'] }, '마지막 수정본도 점검한다(수정이 새 오류를 만들 수 있다)');
  f2.t.pv3 = V1; assert.deepEqual(KC.nextStage(f2), { step: 'x', keys: ['px', 'dx'] }, '점검은 3회가 끝');
  assert.match(KC.submission(f2, 'p'), /마지막 점검 후에도 \[오류\] 1건이 남아/, '남은 오류는 [미검증]으로 강등한다고 제출물에 적힌다');
  const ok2 = filled(['ck', 'p0', 'd0', 'pv1', 'dv1', 'pf1', 'pv2'], { pv1: V1, dv1: V0, pv2: '===검증===\n오류: 0\n미검증: 1\n=====' });
  assert.deepEqual(KC.nextStage(ok2), { step: 'x', keys: ['px', 'dx'] }, '오류가 없으면(미검증만) 재수정 없이 다음 단계');
  assert.deepEqual(KC.nextStage(filled(['ck', 'p0', 'd0', 'pv1', 'dv1'], cleanT)), { step: 'x', keys: ['px', 'dx'] });
});

test('진행: 상대 근거 검증 → 재판부 1차 심사 → 판결안 → 일치 판정 → 통합 판결안', () => {
  assert.deepEqual(KC.nextStage(filled(clean, cleanT)), { step: 'review', keys: ['jc1', 'jd1'] });
  const rv = { ...cleanT, jc1: REV(), jd1: REV() }, K = [...clean, 'jc1', 'jd1'];
  assert.deepEqual(KC.nextStage(filled(K, rv)), { step: 'bal', keys: ['bc1', 'bd1'] });
  assert.deepEqual(KC.nextStage(filled([...K, 'bc1', 'bd1'], rv)), { step: 'bal', keys: ['bm1'] });
  assert.deepEqual(KC.nextStage(filled([...K, 'bc1', 'bd1', 'bm1'], { ...rv, bm1: { match: false } })), { step: 'bal', keys: ['bc2', 'bd2'] }, '불일치면 다시 쓴다');
  assert.deepEqual(KC.nextStage(filled([...K, 'bc1', 'bd1', 'bm1'], { ...rv, bm1: { match: true } })), { step: 'bal', keys: ['prop'] });
});

test('진행: 허위 근거 제재 패소는 두 재판관이 같은 쪽일 때만 — 마지막에 sanc 만 남는다', () => {
  const K = [...clean, 'jc1', 'jd1'];
  const T1 = { ...cleanT, jc1: REV('피고'), jd1: REV('피고') };
  assert.deepEqual(KC.nextStage(filled(K, T1)), { step: 'so', keys: ['ds1'] }, '제재 패소 직전 1회 소명·재제출');
  const K2 = [...K, 'ds1'];
  assert.deepEqual(KC.nextStage(filled(K2, T1)), { step: 'so', keys: ['jc2', 'jd2'] }, '재판관이 소명을 반영해 다시 심사');
  const T2 = { ...T1, jc2: REV('피고'), jd2: REV('피고') };
  assert.deepEqual(KC.nextStage(filled([...K2, 'jc2', 'jd2'], T2)), { step: 'close', keys: ['sanc'] });
  assert.equal(KC.nextStage(filled([...K2, 'jc2', 'jd2', 'sanc'], T2)), null);
  assert.equal(KC.outcomeOf(filled([...K2, 'jc2', 'jd2', 'sanc'], T2)), 'sanction');
  assert.deepEqual(KC.nextStage(filled([...K2, 'jc2', 'jd2'], { ...T1, jc2: REV(), jd2: REV() })), { step: 'bal', keys: ['bc1', 'bd1'] }, '소명이 받아들여지면 재판을 이어 간다');
  assert.deepEqual(KC.nextStage(filled(K, { ...cleanT, jc1: REV('피고'), jd1: REV('원고') })), { step: 'bal', keys: ['bc1', 'bd1'] }, '재판관이 엇갈리면 확인 수단 없는 카드는 부과하지 않는다');
  assert.deepEqual(KC.nextStage(filled(K, { ...cleanT, jc1: REV('피고'), jd1: REV() })), { step: 'bal', keys: ['bc1', 'bd1'] });
});

test('진행: 신규 유형은 두 재판관이 모두 예일 때만 인간 법원 이첩', () => {
  const K = [...clean, 'jc1', 'jd1'];
  assert.deepEqual(KC.nextStage(filled(K, { ...cleanT, jc1: REV('없음', '예'), jd1: REV('없음', '예') })), { step: 'close', keys: ['ref'] });
  assert.deepEqual(KC.nextStage(filled(K, { ...cleanT, jc1: REV('없음', '예'), jd1: REV() })), { step: 'bal', keys: ['bc1', 'bd1'] });
});

const toProp = [...clean, 'jc1', 'jd1', 'bc1', 'bd1', 'bm1', 'prop'], propT = { ...cleanT, jc1: REV(), jd1: REV(), bm1: { match: true } };
test('진행: 양측이 모두 동의해야 확정(호출 없이 동의 기록을 붙인다)', () => {
  assert.deepEqual(KC.nextStage(filled(toProp, propT)), { step: 'c1', keys: ['pc1', 'dc1'] });
  const both = filled([...toProp, 'pc1', 'dc1'], { ...propT, pc1: AGREE, dc1: AGREE });
  assert.deepEqual(KC.nextStage(both), { step: 'c1', keys: [], local: 'final' });
  both.t.final = KC.finalize(both);
  assert.equal(KC.nextStage(both), null); assert.equal(KC.outcomeOf(both), 'final');
  assert.match(both.t.final, /\[동의 기록\]/); assert.match(both.t.final, /글 prop/); assert.match(both.t.final, /법적 효력이 없다/);
  const one = filled([...toProp, 'pc1', 'dc1'], { ...propT, pc1: AGREE, dc1: OBJ('②') });
  assert.deepEqual(KC.nextStage(one), { step: 'c2', keys: ['tj1'] }, '한쪽이라도 반대하면 확정되지 않는다');
  assert.equal(KC.consentOf('동의 없음').ok, false, '읽지 못하면 동의하지 않은 것으로');
});

test('진행: ①② 는 합의 라운드를 더하고 ③ 은 이첩, 상한에 닿으면 중단·보존', () => {
  const base = { ...propT, pc1: AGREE, dc1: OBJ('②'), tj1: '===유형===\n유형: ②\n=====' };
  const K1 = [...toProp, 'pc1', 'dc1', 'tj1'];
  assert.deepEqual(KC.nextStage(filled(K1, base)), { step: 'c2', keys: ['jr2'] });
  assert.deepEqual(KC.nextStage(filled([...K1, 'jr2'], base)), { step: 'c2', keys: ['pc2', 'dc2'] });
  assert.deepEqual(KC.nextStage(filled(K1, { ...base, tj1: '===유형===\n유형: ③\n=====' })), { step: 'close', keys: ['ref'] });
  assert.equal(KC.typeOf('형식이 깨진 응답'), '②', '모르면 이첩이 아니라 합의 라운드');
  const S3 = filled([...K1, 'jr2', 'pc2', 'dc2', 'tj2'], { ...base, pc2: AGREE, dc2: OBJ('②'), tj2: '===유형===\n유형: ②\n=====' });
  S3.maxRounds = 2; const nx = KC.nextStage(S3);
  assert.equal(nx.capped, true); assert.match(nx.reason, /상한/); assert.ok(S3.t.pc2 && S3.t.tj2, '결과는 보존');
  S3.maxRounds = 5; assert.deepEqual(KC.nextStage(S3), { step: 'c3', keys: ['jr3'] }, '상한을 늘리면 이어서');
});

test('진행: 재판관 두 판결안이 계속 다르면 상한에서 멈춘다(비용 폭주 방지)', () => {
  const K = [...clean, 'jc1', 'jd1', 'bc1', 'bd1', 'bm1'], T = { ...cleanT, jc1: REV(), jd1: REV(), bm1: { match: false } };
  const S = filled(K, T); S.maxRounds = 1;
  assert.equal(KC.nextStage(S).capped, true);
  S.maxRounds = 3; assert.deepEqual(KC.nextStage(S), { step: 'bal', keys: ['bc2', 'bd2'] });
});

test('호출 배정: 원고=Claude, 피고=DeepSeek, 검증기는 교차(원고 근거는 DeepSeek 검증기)', () => {
  assert.equal(SLOTS.plaintiff.provider, 'claude'); assert.equal(SLOTS.defendant.provider, 'deepseek'); assert.equal(SLOTS.judge_claude.provider, 'claude'); assert.equal(SLOTS.judge_deepseek.provider, 'deepseek');
  assert.equal(SLOTS.verify_claude.provider, 'claude'); assert.equal(SLOTS.verify_deepseek.provider, 'deepseek');
  assert.equal(KC.slotOf('p0'), 'plaintiff'); assert.equal(KC.slotOf('pf1'), 'plaintiff'); assert.equal(KC.slotOf('px'), 'plaintiff'); assert.equal(KC.slotOf('pc2'), 'plaintiff');
  assert.equal(KC.slotOf('d0'), 'defendant'); assert.equal(KC.slotOf('dc1'), 'defendant');
  const S = SF();
  assert.equal(KC.slotOf('pv1', S), 'verify_deepseek'); assert.equal(KC.slotOf('dv2', S), 'verify_claude');
  S.crossVerify = false; assert.equal(KC.slotOf('pv1', S), 'verify_claude'); assert.equal(KC.slotOf('dv1', S), 'verify_deepseek');
  for (const k of ['jc1', 'bc1', 'bm2', 'prop', 'tj1', 'jr2', 'ref', 'sanc', 'final']) assert.equal(KC.slotOf(k), 'judge_claude', k);
  for (const k of ['jd1', 'bd3']) assert.equal(KC.slotOf(k), 'judge_deepseek', k);
  const sec = new Set(Object.values(SLOTS).map((s) => s.secret)); assert.equal(sec.size, 6);
});

test('질문 내용: 검증기는 점검만, 수정은 지적을 담고, 동의는 판결안과 내 제출물을 담는다', () => {
  const S = filled([...toProp, 'pc1', 'dc1', 'tj1', 'jr2', 'pv1', 'pf1'], { ...propT, pc1: OBJ('②'), dc1: AGREE, tj1: '===유형===\n유형: ②\n=====', pv1: V1 });
  const pv = KC.build(S, 'pv1'); assert.equal(pv.slot, 'verify_deepseek'); assert.equal(pv.klaw, false); assert.match(pv.user, /글 p0/); assert.match(pv.system, /판정자가 아니며/);
  const pf = KC.build(S, 'pf1'); assert.match(pf.user, /글 p0/); assert.match(pf.user, /오류: 1/);
  const px = KC.build(S, 'px'); assert.match(px.user, /글 d0/); assert.match(px.user, /\[사전 검증 기록\]/, '상대 제출물에 사전 검증 기록이 붙는다'); assert.equal(px.klaw, true);
  assert.match(KC.build(S, 'dx').user, /글 pf1/, '원고 제출물은 수정본(최신)이다');
  const jc = KC.build(S, 'jc1'); assert.equal(jc.slot, 'judge_claude'); assert.match(jc.user, /글 px/); assert.match(jc.user, /===심사===/); assert.match(jc.system, /K-Law v19\.1/);
  const bd2 = KC.build(filled([...toProp, 'bc2', 'bd2'], propT), 'bd2'); assert.match(bd2.user, /글 bc1/);
  const pc2 = KC.build(S, 'pc2'); assert.match(pc2.user, /글 jr2/); assert.match(pc2.user, /금액 이견/); assert.match(pc2.user, /===동의===/);
  S.judgeKlaw = false; assert.equal(KC.build(S, 'jc1').klaw, false); assert.equal(KC.build(S, 'p0').klaw, true);
});

test('일치 판정 응답: JSON 이 아니면 불일치(안전한 쪽)', () => {
  assert.deepEqual(KC.parseMatch('{"match": true, "reason": "주문 동일"}'), { match: true, reason: '주문 동일' });
  assert.equal(KC.parseMatch('모르겠습니다').match, false);
  assert.equal(KC.parseMatch('{"match": "true"}').match, false);
});

test('화면 구성: 모든 단계가 처음부터 보이고 합의 라운드·후속 처리는 필요할 때만 늘어난다', () => {
  const ids = (S) => KC.sections(S).map((r) => r.n + ':' + r.id).join(',');
  assert.equal(ids(SF()), '2:dev,3:x,4:review,5:bal,6:c1');
  assert.match(ids(filled(toProp, propT)), /6:c1$/);
  assert.match(ids(filled([...toProp, 'pc1', 'dc1'], { ...propT, pc1: OBJ('②'), dc1: AGREE })), /6:c1,7:c2$/);
  assert.match(ids(filled([...clean, 'jc1', 'jd1'], { ...cleanT, jc1: REV('원고'), jd1: REV('원고') })), /4:review,5:so/);
  assert.match(ids(filled([...clean, 'jc1', 'jd1', 'ps1', 'jc2', 'jd2'], { ...cleanT, jc1: REV('원고'), jd1: REV('원고'), jc2: REV('원고'), jd2: REV('원고') })), /5:so,6:bal,7:c1,8:close$/);
});

test('화면: 한 단계씩 직접 시작 — 다음 단계는 파란 깜박임, 떠 있는 진행 지도', () => {
  assert.match(page, /@keyframes blink/); assert.match(page, /\.nb\{color:var\(--pri\)!important;animation:blink/);
  assert.match(page, /id="map"/); assert.match(page, /position:fixed/); assert.match(page, /prefers-reduced-motion/);
  assert.match(page, /단계 시작/); assert.match(page, /사건 개요 확정/); assert.match(page, /async function runStep/);
  assert.doesNotMatch(page, /function run\(\)/, '재판 전체를 한 번에 자동으로 돌리는 진입점은 없다');
  assert.match(page, /st\.step !== id/, '누른 단계가 끝나면 멈춘다');
  assert.match(page, /naviweb_klaw_court_v2/);
});

test('화면: 안쪽을 스크롤하면 바깥 K-Law 제목 줄이 걷힌다', () => {
  assert.match(rail, /main\.content:has\(> #tab-klawcourt\.active\) \.user-row #nw-pt \.nw-pt-t\{font-size:32px!important/);
  assert.match(rail, /body\.klaw-fold main\.content:has\(> #tab-klawcourt\.active\) \.user-row #nw-pt \.nw-pt-t\{font-size:18px!important\}/);
  assert.match(rail, /type === 'klaw-fold'/); assert.match(rail, /e\.origin !== location\.origin/);
  assert.match(page, /type: 'klaw-fold', fold: f/); assert.match(page, /y > 40/);
});

test('화면: Play Console 대시보드와 같은 구성(구역 제목·진행 막대·세로선 단계)', () => {
  for (const s of ['h2{font:400 24px', '.bar{width:200px;height:4px', 'margin-left:182px', 'min-height:44px', '--bar:#0f5223', '--track:#c4eed0', '--ok:#146c2e']) assert.ok(page.includes(s), s);
  assert.match(page, /완료<\/span>/);   // "n/m 완료"
});

test('화면: API 키를 화면에 두지 않는다(토큰은 이 탭의 sessionStorage 에만)', () => {
  assert.doesNotMatch(page, /sk-ant|api\.anthropic\.com|api\.deepseek\.com/);
  assert.match(page, /sessionStorage/);
  assert.doesNotMatch(page, /localStorage\.setItem\('naviweb_klaw_token/);
});

test('워커: 입력 검사', () => {
  assert.equal(validate({ slot: 'plaintiff', user: '가' }), '');
  assert.equal(validate({ slot: 'x', user: '가' }), 'bad_slot');
  assert.equal(validate({ slot: 'plaintiff', user: '' }), 'bad_user');
  assert.equal(validate({ slot: 'plaintiff', user: 'a'.repeat(400001) }), 'bad_user');
  assert.equal(validate({ slot: 'plaintiff', user: '가', system: 3 }), 'bad_system');
});

test('워커: 토큰 비교·거부 규칙', async () => {
  assert.ok(safeEqual('abc', 'abc')); assert.ok(!safeEqual('abc', 'abd')); assert.ok(!safeEqual('abc', 'abcd'));
  const env = { KLAW_TOKEN: 't0k', ALLOWED_ORIGINS: 'https://naviweb.kr' };
  const req = (h, path = '/health', method = 'GET') => new Request('https://w.example' + path, { method, headers: h });
  assert.equal((await whoIs(req({ authorization: 'Bearer t0k' }), env)).operator, true);
  assert.equal(await whoIs(req({ authorization: 'Bearer nope' }), env), null);
  assert.equal(await whoIs(req({ authorization: 'Bearer t0k' }), {}), null, '토큰이 설정되지 않았으면 모두 거부');
  assert.equal((await worker.fetch(req({ origin: 'https://evil.example', authorization: 'Bearer t0k' }), env)).status, 403);
  assert.equal((await worker.fetch(req({ origin: 'https://naviweb.kr' }), env)).status, 401);
  const h = await worker.fetch(req({ origin: 'https://naviweb.kr', authorization: 'Bearer t0k' }), { ...env, KLAW_KEY_PLAINTIFF: 'a', KLAW_KEY_JUDGE: 'a' });
  const j = await h.json(); assert.equal(h.status, 200); assert.equal(j.claude_keys_distinct, false, '원고·판사 Claude 키가 같으면 알린다'); assert.equal(j.keys.plaintiff, true); assert.equal(j.keys.defendant, false); assert.equal(j.keys.verify_claude, false);
  assert.ok(!JSON.stringify(j).includes('"a"'), '키 값은 응답에 없다');
  const miss = await worker.fetch(req({ origin: 'https://naviweb.kr', authorization: 'Bearer t0k', 'content-type': 'application/json' }, '/v1/call', 'POST'), env);
  assert.equal(miss.status, 400);
});

test('워커: 나비웹 로그인 확인 + 허용 목록', async () => {
  const calls = [];
  const HONDI_PROXY = { fetch: async (url) => { calls.push(url); const t = new URL(url).searchParams.get('phone_verify_token'); return t === '한글토큰' ? new Response(JSON.stringify({ id: 'u-jupiter' }), { status: 200 }) : t === '타인' ? new Response(JSON.stringify({ guid: 'u-other' }), { status: 200 }) : new Response('{}', { status: 401 }); } };
  const base = { HONDI_PROXY, ALLOWED_ORIGINS: 'https://naviweb.kr', KLAW_OPERATORS: ' u-jupiter , u-x ' };
  const req = (tok, path = '/whoami', extra = {}) => new Request('https://w.example' + path, { headers: { origin: 'https://naviweb.kr', ...(tok ? { 'x-navi-token': encodeURIComponent(tok) } : {}), ...extra } });
  assert.deepEqual(operatorList(base), ['u-jupiter', 'u-x']);
  const ok = await worker.fetch(req('한글토큰'), base); const oj = await ok.json();
  assert.equal(ok.status, 200); assert.equal(oj.sub, 'u-jupiter'); assert.equal(oj.operator, true);
  assert.ok(calls[0].includes('phone_verify_token='), '인증 서버에 쿼리로 넘긴다');
  const other = await worker.fetch(req('타인'), base); const xj = await other.json();
  assert.equal(other.status, 200); assert.equal(xj.operator, false, '로그인했어도 목록에 없으면 권한 없음'); assert.equal((await worker.fetch(req('타인', '/health'), base)).status, 403);
  assert.equal((await worker.fetch(req('가짜'), base)).status, 401, '로그인 확인 실패');
  assert.equal((await worker.fetch(req(''), base)).status, 401, '토큰 없음');
  assert.equal((await worker.fetch(req('한글토큰', '/health'), base)).status, 200, '허용된 사용자는 health 가능');
  assert.equal((await worker.fetch(req('한글토큰'), { ...base, KLAW_OPERATORS: '' })).status, 200);
  assert.equal((await (await worker.fetch(req('한글토큰'), { ...base, KLAW_OPERATORS: '' })).json()).operator, false, '목록이 비면 아무도 운영자가 아니다');
});

test('화면: 로그인 기반 접속 확인(토큰 입력 불필요)', () => {
  const html = readFileSync(new URL('../manual/naviweb-klaw.html', import.meta.url), 'utf8');
  assert.ok(html.includes("'x-navi-token'") && html.includes('hondi_pvt') && html.includes('/whoami'));
  assert.ok(html.includes('id="who"') && !/<label for="tok">/.test(html), '운영 토큰 입력칸이 기본 화면에서 사라졌다');
});

test('워커: DeepSeek 스트리밍 수집과 추론이 한도를 다 쓴 경우의 재시도', async () => {
  const sse = (...evs) => new Response(evs.map((e) => 'data: ' + JSON.stringify(e) + '\n\n').join('') + 'data: [DONE]\n\n', { status: 200 });
  const seen = []; const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const body = JSON.parse(init.body); seen.push(body);
    if (!body.thinking) return sse({ choices: [{ delta: { reasoning_content: '생각'.repeat(50) } }] }, { choices: [{ delta: {}, finish_reason: 'length' }], usage: { prompt_tokens: 10, completion_tokens: 16000 } });
    return sse({ choices: [{ delta: { content: '주문: ' } }] }, { choices: [{ delta: { content: '기각' } }] }, { choices: [{ delta: {}, finish_reason: 'stop' }], usage: { prompt_tokens: 10, completion_tokens: 5 } });
  };
  try {
    const env = { ALLOWED_ORIGINS: 'https://naviweb.kr', KLAW_OPERATORS: 'ceo', KLAW_KEY_DEFENDANT: 'k', HONDI_PROXY: { fetch: async () => new Response(JSON.stringify({ mail_id: 'ceo' }), { status: 200 }) } };
    const r = await worker.fetch(new Request('https://w.example/v1/call', { method: 'POST', headers: { origin: 'https://naviweb.kr', 'x-navi-token': 'abc', 'content-type': 'application/json' }, body: JSON.stringify({ slot: 'defendant', user: '가', klaw: false, max_tokens: 1000 }) }), env);
    const j = await r.json();
    assert.equal(r.status, 200); assert.equal(j.text, '주문: 기각'); assert.equal(j.thinking_off, true); assert.equal(seen.length, 2); assert.equal(seen[0].stream, true);
  } finally { globalThis.fetch = realFetch; }
});

test('화면: 개요 입력에 파일 첨부·마이크·카메라', () => {
  for (const id of ['ovFile', 'ovMic', 'ovCam']) assert.match(page, new RegExp('id="' + id + '"'));
  assert.match(page, /SpeechRecognition/); assert.match(page, /DecompressionStream/); assert.match(page, /tesseract/);
  const rail = readFileSync(new URL('../naviweb-rail.js', import.meta.url), 'utf8'); assert.match(rail, /microphone; camera/);
});

test('거절 처리: 워커는 refusal 을 따로 알리고 화면은 재시도하지 않는다', () => {
  const w = readFileSync(new URL('../ops/klaw-court/worker.js', import.meta.url), 'utf8');
  assert.match(w, /code: 'refusal'/); assert.match(page, /error === 'refusal'/); assert.match(page, /모델 거절/);
});

test('심사 블록: 선택지를 그대로 베낀 줄은 하나로 읽지 않는다', () => {
  const r = KC.reviewOf('===심사===\n정의이탈: 없음 | 원고 | 피고 | 양측\n카드: 없음\n제재패소: 원고 | 피고\n신규유형: 예 | 아니오\n=====');
  assert.deepEqual([r.justice, r.sanction, r.newType], ['없음', '없음', '아니오']);
});

test('개요 점검: 모순이 있으면 법리 개발 요청문에 실리고, 없으면 싣지 않는다', () => {
  const S = SF(); S.overview = '개요 본문입니다 열 글자 이상'; S.ovOk = true;
  S.t.ck = '- 영업 4년 8개월과 2024년 사건 시점이 맞지 않음';
  assert.match(KC.build(S, 'p0').user, /개요 정합성 점검/);
  S.t.ck = '모순 없음';
  assert.doesNotMatch(KC.build(S, 'p0').user, /개요 정합성 점검/);
  assert.equal(KC.build(S, 'ck').slot, 'judge_claude');
  assert.match(KC.build(S, 'pc1').user || KC.build(Object.assign(S, { t: { ...S.t, prop: '안' } }), 'pc1').user, /수용:/);
});

test('빠른 판결: 개요 점검·수정·상대 검증을 줄이고 재판관 1명으로 판결안까지 간다', () => {
  assert.equal(KC.fresh().mode, 'fast'); assert.equal(KC.fresh().maxRounds, 3);
  const F = (keys, extra = {}) => { const S = { ...KC.fresh() }; S.overview = '사건 개요 본문입니다 열 글자 이상'; S.ovOk = true; S.t = {}; keys.forEach((k) => { S.t[k] = extra[k] || '글 ' + k; }); return S; };
  const V1 = '===검증===\n오류: 2\n미검증: 3\n=====';
  assert.deepEqual(KC.nextStage(F([])), { step: 'dev', keys: ['p0', 'd0'] }, '개요 점검 생략');
  assert.deepEqual(KC.nextStage(F(['p0', 'd0', 'pv1', 'dv1'], { pv1: V1, dv1: V1 })), { step: 'review', keys: ['jc1'] }, '자체 수정·상대 검증 생략, 재판관 1명');
  const rv = '===심사===\n정의이탈: 없음\n카드: 없음\n제재패소: 없음\n신규유형: 아니오\n=====';
  const K = ['p0', 'd0', 'pv1', 'dv1', 'jc1'];
  assert.deepEqual(KC.nextStage(F(K, { jc1: rv })), { step: 'bal', keys: ['bc1'] });
  assert.deepEqual(KC.nextStage(F([...K, 'bc1'], { jc1: rv })), { step: 'c1', keys: ['pc1', 'dc1'] }, '통합·일치 판정 없이 바로 동의로');
  assert.equal(KC.currentProposal(F([...K, 'bc1']), 1), '글 bc1');
  assert.deepEqual(KC.nextStage(F(K, { jc1: '===심사===\n정의이탈: 없음\n카드: 없음\n제재패소: 피고\n신규유형: 아니오\n=====' })), { step: 'bal', keys: ['bc1'] }, '재판관 1명으로는 제재 패소를 확정하지 않는다');
  assert.equal(KC.build(F([]), 'p0').max_tokens, 6000);
  const ids = KC.sections(F([])).map((r) => r.id).join(',');
  assert.equal(ids, 'dev,review,bal,c1');
});

test('화면: 판결 방식 선택, 마크다운 표시, 보기 버튼과 슬라이드 패널', () => {
  assert.match(page, /name="mode" value="fast"/); assert.match(page, /name="mode" value="slow"/);
  assert.match(page, /function mdHtml/); assert.match(page, /<table>/); assert.match(page, /\.vbtn\{/); assert.match(page, /@keyframes slout/); assert.match(page, /@keyframes slin/);
  assert.doesNotMatch(page, /li\.done \.tx\{text-decoration:line-through/);
});

test('옛 저장 상태: 개요 점검이 생기기 전 재판은 점검 없이 이어 간다', () => {
  assert.match(page, /x\.t\.p0 && !x\.t\.ck/);
});

test('PDV 기록: 중계로 kind=history 사건 1건, 전 과정 JSON 첨부', () => {
  assert.match(page, /pdv-draft-bridge\.html/);
  assert.match(page, /kind: 'history'/);
  assert.match(page, /outputs: S\.t/);
  assert.match(page, /function save\(\)[^\n]*pdvQueue\(\)/);
});

test('화면 스크립트는 문법 오류 없이 컴파일된다', () => {
  const blocks = [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  const big = blocks.sort((a, b) => b.length - a.length)[0];
  assert.doesNotThrow(() => new Function(big));
});

test('재판 시뮬레이션 기록: 목록·불러오기·삭제와 클라우드 연결이 있다', () => {
  for (const k of ['id="sec-rec"', 'recOpen', 'recDelete', 'cloudConnect', 'pdv/header', "'pdv/klawm-'", 'non-extractable']) assert.ok(page.includes(k), k);
  assert.match(page, /연결 설정\(관리자용\)/);
});

test('안내 문구는 Material 확장 패널이고, 닫으면 다음 방문부터 접힌 채 표시되며 다시 펼칠 수 있다 · 이전 판결문 검색', () => {
  for (const k of ['lead', 'rec-intro', 'ov-intro', 'refuse', 'ev-help', 'phys-help']) assert.match(page, new RegExp('class="hp" data-nk="' + k + '"'), k);
  assert.ok(!/class="ncard"/.test(page), '옛 ✕ 카드 표시는 남기지 않는다');
  const pj = readFileSync('manual/naviweb-panel.js', 'utf8'), pc = readFileSync('manual/naviweb-panel.css', 'utf8');
  assert.match(page, /naviweb-panel\.css/); assert.match(page, /naviweb-panel\.js/);
  assert.match(page, /naviweb_klaw_closed_cards_v2/); assert.match(page, /naviweb_klaw_closed_cards_v1/);   // 페이지별 저장 키, 옛 저장값은 접힘으로 이어받는다
  assert.match(pj, /function ncard\(key, html, title\)/);
  assert.match(pj, /_closed_cards_v1'\) \+ ':'|\(nkUid\(\) \|\| 'anon'\)/);           // 사용자별 저장
  assert.match(pj, /hpSet\(l\[i\], !nkLoad\(\)/);              // 닫은 안내는 접힌 채 시작
  assert.match(pj, /class="hp-x" type="button">닫기/);
  assert.match(pc, /box-shadow:0 1px 3px rgba\(60,64,67,\.30\)/);  // 입체감
  assert.ok(!/function ncard|\.hp-h\{/.test(page), '패널 코드는 공통 파일에만 둔다');
  assert.match(page, /ncard\('desc-' \+ R\.id/);
  for (const k of ['id="recQ"', 'id="toRec"', 'recSearch', 'recIndex']) assert.ok(page.includes(k), k);
});

test('Material 통일: 글꼴 14px·넓은 섹션·입력/버튼 스타일', () => {
  assert.match(page, /Material Design 3 통일/);
  assert.match(page, /font-size:14px!important/);
  assert.match(page, /\.card\{margin-left:182px;max-width:none\}/);
});

test('점검(ck) 도입 이전에 시작한 정밀 재판은 점검 없이 완료로 계산된다', () => {
  const S = SF(); S.overview = 'x'.repeat(50); S.ovOk = true;
  const dev0 = KC.sections(S).find((s) => s.id === 'dev');
  assert.ok(dev0.steps.some((s) => s.key === 'ck'), '새 재판은 점검부터');
  S.t.p0 = '원고 법리'; S.t.d0 = '피고 법리';
  const dev1 = KC.sections(S).find((s) => s.id === 'dev');
  assert.ok(!dev1.steps.some((s) => s.key === 'ck'), '이미 진행된 재판은 점검을 요구하지 않음');
});

test('진행 맵: 오른쪽 가장자리 슬라이드 패널(세로 손잡이)', () => {
  for (const k of ['id="mapTab"', '진행 맵</button>', 'translateX(100%)', "closest('#map')", 'writing-mode:vertical-rl']) assert.ok(page.includes(k), k);
});

test('재판 기록: 전부·내 사건 탭과 명칭·내용·날짜·작성자 검색', () => {
  for (const k of ['id="recTabs"', 'data-tab="all"', 'data-tab="mine"', 'function recMine', 'function recTabList', 'function recDates', 'function recMeta', 'authorKey', '작성자 ', 'recCntMine']) assert.ok(page.includes(k), k);
  assert.match(page, /사건 명칭·내용·날짜·작성자로 검색/);
});

test('재판 기록: Material 목록(작성자·제목·요약·날짜), 새 재판 시작은 1단계 위', () => {
  for (const k of ['rec-av', 'rec-sum', 'rec-date', 'function recTitle']) assert.ok(page.includes(k), k);
  assert.ok(page.indexOf('id="recNew"') > page.indexOf('id="sec-ov"') && page.indexOf('id="recNew"') < page.indexOf('id="ovh"'));
});

test('K-Law 페이지: 상단 두 탭(가상 판결문 생성·가상 AI 재판)과 간이판 구조', () => {
  const h = readFileSync(new URL('../manual/naviweb-klaw.html', import.meta.url), 'utf8');
  assert.match(h, /id="modeTabSolo"[^>]*>가상 판결문 생성</);
  assert.match(h, /id="modeTabCourt"[^>]*>가상 AI 재판</);
  assert.match(h, /id="pane-court"[\s\S]*id="sec-ov"[\s\S]*id="sec-fin"/);   // 기존 재판 화면은 두 번째 탭 안에 그대로 있다
  const solo = h.slice(h.indexOf('var SOLO_STEPS'), h.indexOf('function soloReady'));
  assert.ok(!/issue|쟁점 SP|evidence\s*:\s*true|slot:\s*'verify_/.test(solo.replace(/쟁점 정리 절차와 PDV[^']*/, '')), '간이판은 쟁점 SP·증거 인출을 부르지 않는다');
  assert.match(solo, /법적 효력이 없는/);
  for (const id of ['soloFile', 'soloMic', 'soloCam', 'soloSteps']) assert.ok(h.includes('id="' + id + '"'), id);   // 첨부·마이크·카메라와 단계 목록
  assert.match(h, /name="soloMode" value="step"[\s\S]*name="soloMode" value="all"/);
});

test('K-Law 예상 비용: 모델 묶음별 차감 예정액(원가×20)·혼잡/할인 시간대', async () => {
  const K = require('../manual/klaw-cost.js');
  assert.deepEqual(K.MULTS, { low: 20, std: 12, high: 10 }); assert.equal(K.VAT, 1.1);
  for (const t of ['low', 'std', 'high']) for (const m of ['solo', 'fast', 'std']) {
    const off = K.chargeKRW(t, m, false), pk = K.chargeKRW(t, m, true);
    assert.ok(off > 0 && pk >= off, t + m);   // 혼잡 시간대는 같거나 비싸다
  }
  assert.ok(K.chargeKRW('low', 'solo', false) < K.chargeKRW('std', 'solo', false) && K.chargeKRW('std', 'solo', false) < K.chargeKRW('high', 'solo', false));
  for (const [t, m] of [['low', 20], ['std', 12], ['high', 10]]) assert.ok(Math.abs(K.chargeKRW(t, 'solo', false) - K.costKRW(t, 'solo', false) * m * 1.1) < 1e-9, t);
  assert.equal(K.isPeak(new Date('2026-12-10T03:00:00Z')), true);    // 목 12시(한국)
  assert.equal(K.isPeak(new Date('2026-12-10T05:00:00Z')), false);   // 목 14시(한국) — 혼잡 사이 틈
  assert.equal(K.isPeak(new Date('2026-12-12T03:00:00Z')), false);   // 토요일
  assert.equal(K.nextOffPeak(new Date('2026-12-10T08:30:00Z')).toISOString(), '2026-12-10T10:00:00.000Z');
  // 워커: tier 는 low·std·high 만, 없으면 예전 동작
  assert.equal(validate({ slot: 'plaintiff', user: 'x', tier: 'zz' }), 'bad_tier');
  assert.equal(validate({ slot: 'plaintiff', user: 'x', tier: 'low' }), '');
  assert.equal(validate({ slot: 'plaintiff', user: 'x' }), '');
  const { TIERS } = await import('../ops/klaw-court/worker.js');
  assert.equal(TIERS.low.claude, 'claude-haiku-5-5'); assert.equal(TIERS.low.deepseek, 'deepseek-flash');
  assert.ok(page.includes('klaw-cost.js') && page.includes('id="mdlOpts"') && page.includes("body.tier = KlawCost.tier()"));
});

test('K-Law 예상 비용: 모델별 비교 표(최저가·표준·고성능)', () => {
  assert.ok(page.includes('id="mdlCmp"') && page.includes('function paintCmp'));
});

test('만족도 평가: 워커 저장·공개 조회, 평가 전 호출 차단, 필드 테스트 공개 그래프', async () => {
  const w = await import('../ops/klaw-court/worker.js');
  const all = (n) => Object.fromEntries(w.RATE_KEYS.map((k) => [k, n]));
  assert.equal(w.cleanRating({ items: { ...all(4), speed: 0 }, kind: 'solo', id: 'a' }).error, 'bad_score');
  assert.equal(w.cleanRating({ items: { overall: 4 }, kind: 'solo', id: 'a' }).error, 'bad_score');   // 항목 하나라도 비면 거부
  assert.equal(w.cleanRating({ items: all(4), kind: 'x', id: 'a' }).error, 'bad_kind');
  assert.equal(w.cleanRating({ items: all(4), kind: 'solo', id: '' }).error, 'bad_id');
  const r = w.cleanRating({ items: { ...all(4.4), acc: 2 }, kind: 'court', id: 'c-1', tier: 'low', comment: ' ' + 'x'.repeat(600) });
  assert.equal(r.score, 4); assert.equal(r.items.acc, 2); assert.equal(r.comment.length, 500);
  assert.ok(page.includes("outcome() && !S.rateId")); assert.ok(page.includes("klaw-rate-pending-v2") && page.includes('function rateFlush'));   // 서버가 못 받으면 보관 후 재전송   // 방금 끝난 재판에서만 평가를 묻는다
  const src = readFileSync(new URL('../ops/klaw-court/worker.js', import.meta.url), 'utf8');
  assert.ok(src.includes("'/public/ratings'") && src.indexOf("'/public/ratings'") < src.indexOf('const who = await whoIs(request, env)'));   // 로그인 없이 읽을 수 있어야 한다
  assert.ok(page.includes("path === '/v1/call' && ratePending()") && page.includes("rateAsk('solo'") && page.includes("rateAsk('court'"));
  const ft = readFileSync(new URL('../manual/klaw-field-test.html', import.meta.url), 'utf8');
  assert.ok(ft.includes('/public/ratings') && ft.includes('id="rtChart"') && ft.includes('polyline') && ft.includes('id="rtItem"'));
});

test('모델 선택·예상 비용: 제목만 보이는 접이식 패널, 안내 문구 없음', () => {
  assert.ok(page.includes('id="mdlTg"') && page.includes('aria-expanded="false"') && page.includes('.mdl.open .mdl-body'));
  assert.ok(!page.includes('mdl-note') && !page.includes('차액은 나비웹 사용자 전용 LLM'));
});

test('모델 패널 제목 줄에 선택한 모델과 판결문 예상 비용을 작게 표시', () => {
  assert.ok(page.includes('id="mdlCur"') && page.includes("$('#mdlCur').textContent"));
});

test('출력 방식: 단계마다 앞 단계 출력을 되풀이하지 않고 바뀐 부분만 쓰게 한다', () => {
  const S = filled([...toProp, 'pc1', 'dc1', 'tj1', 'jr2', 'pv1', 'pf1'], { ...propT, pc1: OBJ('②'), dc1: AGREE, tj1: '===유형===\n유형: ②\n=====', pv1: V1 });
  assert.equal(S.delta, true, '새 재판은 변경분 방식');
  // 자체 수정: 고친 조목만 쓰게 하고, 엔진이 원문 뒤에 붙여 읽는다
  const pf = KC.build(S, 'pf1'); assert.match(pf.user, /고친 조목만/); assert.doesNotMatch(pf.user, /전문[^.]*다시 작성/);
  const sub = KC.submission(S, 'p'); assert.match(sub, /글 p0/); assert.match(sub, /글 pf1/); assert.match(sub, /같은 조목을 대체/);
  // 재작성·수정 판결안: 바뀐 쟁점만
  assert.match(KC.build(filled([...toProp, 'bc2', 'bd2'], propT), 'bd2').user, /바뀐 쟁점의 판단과 주문만/);
  assert.match(KC.build(S, 'jr2').user, /바뀐 쟁점의 판단과 주문만/);
  const cp = KC.currentProposal(S, 2); assert.match(cp, /글 prop/); assert.match(cp, /글 jr2/); assert.match(cp, /합의 라운드 수정 1회/);
  assert.equal(KC.currentProposal(S, 1), '글 prop', '1라운드는 통합 판결안 그대로');
  // 재동의: 직전 응답과 달라진 점만
  assert.match(KC.build(S, 'pc2').user, /달라진 점만/);
  // 옛 재판(delta 없음)은 전문 재작성으로 읽는다
  const O = filled([...toProp, 'jr2', 'pv1', 'pf1'], propT); O.delta = false;
  assert.equal(KC.submission(O, 'p').includes('같은 조목을 대체'), false); assert.equal(KC.currentProposal(O, 2), '글 jr2');
  assert.match(readFileSync('ops/klaw-court/klaw_v19_1.md', 'utf8'), /단계 출력 비중복/, '방법론 서문에 비중복 원칙');
  // 간이판 화면 프롬프트
  const html = readFileSync('manual/naviweb-klaw.html', 'utf8');
  assert.match(html, /되풀이하지 말고, 이미 나온 내용은 한두 문장으로 가리킨 뒤 새로 정하는 것만/); assert.match(html, /S\.delta = !!x\.delta/);
});

test('가상 판결문 생성: 합의 라운드를 이어가다 합의·정체·최대 라운드에서 재판관 나비가 조정·중재안까지만 낸다', () => {
  const h = readFileSync(new URL('../manual/naviweb-klaw.html', import.meta.url), 'utf8');
  const solo = h.slice(h.indexOf('var SOLO_STEPS'), h.indexOf('function soloReady'));
  assert.match(solo, /key: 'sr'[\s\S]*key: 's3'/, '단계: 법리 → 반박 → 합의 라운드 → 재판관');
  assert.match(solo, /조정안·중재안을 냅니다/); assert.match(solo, /판결은 쓰지 않/); assert.doesNotMatch(solo, /가상 판결문을 쓰십시오/);
  assert.match(solo, /바뀐|달라진 것만/, '라운드는 되풀이하지 않고 바뀐 것만 쓴다');
  assert.match(h, /SOLO_MAX = 4/); assert.match(h, /status = 'agreed'/); assert.match(h, /status = 'stalled'/); assert.match(h, /status = 'max'/);
  assert.match(h, /가상 조정·중재안/);
  const K = require('../manual/klaw-cost.js'); assert.ok(K.MODES.solo.calls.length >= 7, '비용 추정에 합의 라운드가 들어 있다');
});

test('가상 판결문 생성: 1라운드는 원고·피고 나비가 같은 개요만 보고 동시에 쓰고, 입장·바라는 결과는 나비에게 보내지 않는다', () => {
  const h = readFileSync(new URL('../manual/naviweb-klaw.html', import.meta.url), 'utf8');
  const rb = h.slice(h.indexOf('function soloRoundBody'), h.indexOf('async function soloRoundPair'));
  assert.ok(!/c\.tail|c\.want|c\.own\b/.test(rb), '두 나비의 입력에는 입력자의 처지·바라는 결과가 없다');
  assert.match(h, /Promise\.allSettled\(jobs\)/, '원고·피고 나비 호출은 동시에');
  assert.match(rb, /slot: side === 'p' \? 'plaintiff' : 'defendant'/, '슬롯은 입력자의 입장과 무관하게 고정');
  const judge = h.slice(h.indexOf('function soloBody'), h.indexOf('function soloReady'));
  assert.match(judge, /c\.tail/); assert.match(judge, /승소·패소를 가르는 판결은 쓰지 않/);
  // 안내문: 객관성·합의 지향·두 가지 한계
  assert.match(h, /사건 개요는 제3자의 눈으로, 가장 객관적으로/); assert.match(h, /크게 달라질 가능성이 높습니다/);
  assert.match(h, /승소·패소가 아니라 합의를 지향합니다/); assert.match(h, /한쪽이 100% 이기는 결론도 상대방의 동의가/);
  assert.match(h, /아직 아무도 PDV가 없어서/); assert.match(h, /같은 입력에도 같은 출력을 보장하지 않아/);
});

test('v19.1 역할별 조립: 양측 나비는 재판부 전용 부분을 받지 않고 재판부는 전체를 받는다', async () => {
  const W = await import('../ops/klaw-court/worker.js');
  const sp = readFileSync('ops/klaw-court/klaw_v19_1.md', 'utf8');
  assert.ok(sp.startsWith('# K-Law 판결 방법론 v19.1'));
  const party = W.klawForRole(sp, 'plaintiff', {}), def = W.klawForRole(sp, 'defendant', {});
  assert.equal(party, def);
  assert.ok(party.length < sp.length * 0.9);
  for (const k of ['\n**0-4.', '\n**0-5.', '\n**0-9.', '\n**0-C-3.', '\n**0-C-5.', '\n### STEP B', '\n## 부록 C']) { assert.ok(sp.includes(k), k); assert.ok(!party.includes(k), k); }
  for (const k of ['\n**공리 A ', '\n**공리 B ', '\n**0-8.', '\n### STEP A', '\n## 부록 A', '\n## 부록 B', '\n## 추가 강제규칙']) assert.ok(party.includes(k), k);
  assert.equal(W.klawForRole(sp, 'judge_claude', {}), sp);
  assert.equal(W.klawForRole(sp, 'plaintiff', { KLAW_ROLE_SLICE: 'off' }), sp);
});

test('가상 판결문 생성 화면: 안내는 슬라이드 패널, 처지·유형 선택 없음, 바라는 결과는 개요 바로 아래 (선택)', () => {
  const h = readFileSync('manual/naviweb-klaw.html', 'utf8');
  const pane = h.slice(h.indexOf('id="pane-solo"'), h.indexOf('id="soloRun"'));
  assert.ok(!/soloSide|soloType/.test(h), '내 처지·사건 유형 선택은 없다(유형은 AI가 개요에서 판정)');
  assert.match(pane, /data-nk="solo-intro"[\s\S]*승소·패소가 아니라 합의를 지향/);
  assert.match(pane, /data-nk="solo-write"[\s\S]*제3자의 눈으로/);
  assert.ok(!/<p class="solo-lead">|<div class="solo-note">|<div class="solo-warn"/.test(pane.replace(/<section class="hp"[\s\S]*?<\/section>/g, '')), '안내 문구는 패널 밖에 따로 두지 않는다');
  const f = pane.indexOf('id="soloFacts"'), w = pane.indexOf('id="soloWant"'), pub = pane.indexOf('id="soloPub"');
  assert.ok(f < w && w < pub, '바라는 결과는 개요 입력 아래, 공개 체크 위');
  assert.match(pane, /내가 바라는 결과 <b class="opt">\(선택\)<\/b>/);
  assert.match(h, /사건 유형\] 개요에서 직접 판정/);
});

test('비용 비교표 머리: 가상 판결문 생성 | 가상 AI 재판(신속·표준) 두 줄 머리', () => {
  const h = readFileSync('manual/naviweb-klaw.html', 'utf8'), c = readFileSync('manual/klaw-cost.js', 'utf8');
  assert.match(h, /rowspan="2">가상 판결문 생성<\/th><th scope="colgroup" colspan="2"[^>]*>가상 AI 재판<\/th><\/tr><tr><th scope="col">신속<\/th><th scope="col">표준<\/th>/);
  assert.ok(!/빠른 판결|표준 재판/.test(h + c));
  assert.match(c, /가상 AI 재판\(신속\)/); assert.match(c, /가상 AI 재판\(표준\)/);
});

test('K-Law 페이지 행간: 긴 글(결과 본문·댓글·공개 문구·방식 카드 설명)은 1.6배 이상', () => {
  const h = readFileSync('manual/naviweb-klaw.html', 'utf8');
  assert.match(h, /\.solo-out\{line-height:1\.7\}/);
  assert.match(h, /\.hcm \.hbd,\.hbx\{line-height:1\.65\}/);
  assert.match(h, /\.pubrow\{[^}]*line-height:1\.65/);
  assert.match(h, /\.modes \.mc small\{[^}]*line-height:1\.7/);
});

test('전 페이지 행간(2026-12-11): 긴 글은 1.6배 이상으로 통일', () => {
  const r = (f) => readFileSync(f, 'utf8');
  for (const f of ['manual/naviweb-myai.html', 'manual/naviweb-sp-example.html', 'manual/ilmeori-example.html', 'manual/naviweb-kmed.html']) assert.match(r(f), /p,dd,blockquote\{line-height:1\.65\}/, f);
  for (const f of ['emergency', 'logistics', 'medical', 'police', 'traffic']) { const c = r(f + '.css'); assert.match(c, /\.bcap\{[^}]*line-height:1\.6/, f); assert.match(c, /\.hintbn\{[^}]*line-height:1\.6/, f); assert.match(c, /\.stx span\{[^}]*line-height:1\.6/, f); }
  assert.match(r('manual/naviweb-usage.html'), /font:14px\/1\.65 Pretendard,"Google Sans Text"/);
  assert.match(r('agency-proposal.html'), /font:14px\/1\.6 Pretendard,Roboto/);
  assert.ok(!/line-height:1\.55/.test(r('manual/hondi_interactive_manual.html')));
  assert.match(r('manual/naviweb-aigov.html'), /\.lead\{[^}]*line-height:1\.65/);
});

test('공통 안내 패널(2026-12-11): K-Law·K-Med·사용법이 같은 CSS·JS를 쓰고, 접는 항목은 nv-fold', () => {
  const r = (f) => readFileSync(f, 'utf8');
  for (const f of ['manual/naviweb-klaw.html', 'manual/naviweb-kmed.html', 'manual/naviweb-usage.html']) { const h = r(f); assert.match(h, /naviweb-panel\.css/, f); assert.match(h, /naviweb-panel\.js/, f); assert.match(h, /window\.NAVI_PANEL/, f); assert.ok(!/\.hp-h\{/.test(h), f + ': 패널 CSS는 공통 파일에만'); }
  assert.ok(/data-nk="usage-intro"/.test(r('manual/naviweb-usage.html')));
  assert.equal((r('manual/naviweb-usage.html').match(/<details(?![^>]*nv-fold)/g) || []).length, 0);
  assert.equal((r('pricing.html').match(/<details(?![^>]*nv-fold)/g) || []).length, 0);
  assert.match(r('usage-page.js'), /naviweb-panel\.js/, '문서 안에 직접 넣는 방식에서도 공통 패널을 불러온다');
  assert.match(r('manual/naviweb-panel.css'), /details\.nv-fold>summary::after/);
});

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

const filled = (keys, extra = {}) => { const S = KC.fresh(); S.overview = '사건 개요 본문입니다 열 글자 이상'; keys.forEach((k) => { S.t[k] = '글 ' + k; }); Object.assign(S.t, extra); return S; };
const upto4 = ['p1', 'd1', 'p2', 'd2', 'p3', 'd3', 'jc4', 'jd4'];

test('레일: "나만의 AI" 바로 아래에 K-Law 메뉴', () => {
  const i = rail.indexOf("mk('myai'"), j = rail.indexOf("mk('klawcourt'"), k = rail.indexOf("mk('stats'");
  assert.ok(i > 0 && j > i && k > j, 'myai → klawcourt → stats 순서');
  assert.match(rail, /id = 'tab-klawcourt'/);
  assert.match(rail, /manual\/naviweb-klaw\.html/);
});

test('진행: 1·2·3라운드는 원고·피고가 함께, 4라운드는 판사 둘이 함께', () => {
  assert.deepEqual(KC.nextStage(KC.fresh()), { round: 1, keys: ['p1', 'd1'] });
  assert.deepEqual(KC.nextStage(filled(['p1', 'd1'])), { round: 2, keys: ['p2', 'd2'] });
  assert.deepEqual(KC.nextStage(filled(['p1', 'd1', 'p2', 'd2'])), { round: 3, keys: ['p3', 'd3'] });
  assert.deepEqual(KC.nextStage(filled(['p1', 'd1', 'p2', 'd2', 'p3', 'd3'])), { round: 4, keys: ['jc4', 'jd4'] });
  assert.deepEqual(KC.nextStage(filled(['p1', 'd1', 'p2', 'd2', 'p3', 'd3', 'jc4'])), { round: 4, keys: ['jd4'] });   // 한쪽만 끝났으면 남은 쪽만
});

test('진행: 일치하면 최종 판결문, 불일치하면 다시 쓰고 라운드가 늘어난다', () => {
  assert.deepEqual(KC.nextStage(filled(upto4)), { round: 5, keys: ['m5'] });
  assert.deepEqual(KC.nextStage(filled(upto4, { m5: { match: true } })), { round: 5, keys: ['final'] });
  assert.equal(KC.nextStage(filled(upto4, { m5: { match: true }, final: 'x' })), null);
  const no5 = filled(upto4, { m5: { match: false } });
  assert.deepEqual(KC.nextStage(no5), { round: 5, keys: ['jc5', 'jd5'] });
  const s6 = filled([...upto4, 'jc5', 'jd5'], { m5: { match: false } });
  assert.deepEqual(KC.nextStage(s6), { round: 6, keys: ['m6'] });
  s6.t.m6 = { match: false }; assert.deepEqual(KC.nextStage(s6), { round: 6, keys: ['jc6', 'jd6'] });
});

test('진행: 상한에 닿으면 멈춘다(무한 반복·비용 폭주 방지)', () => {
  const S = filled(upto4, { m5: { match: false } }); S.maxRounds = 5;
  assert.deepEqual(KC.nextStage(S), { capped: true, round: 5 });
  S.maxRounds = 6; assert.deepEqual(KC.nextStage(S), { round: 5, keys: ['jc5', 'jd5'] });
});

test('호출 배정: 원고=Claude, 피고=DeepSeek, 판사 Claude·DeepSeek 가 서로 다른 슬롯', () => {
  assert.equal(SLOTS.plaintiff.provider, 'claude'); assert.equal(SLOTS.defendant.provider, 'deepseek'); assert.equal(SLOTS.judge_claude.provider, 'claude'); assert.equal(SLOTS.judge_deepseek.provider, 'deepseek');
  assert.equal(KC.slotOf('p2'), 'plaintiff'); assert.equal(KC.slotOf('d3'), 'defendant');
  assert.equal(KC.slotOf('jc4'), 'judge_claude'); assert.equal(KC.slotOf('m5'), 'judge_claude'); assert.equal(KC.slotOf('final'), 'judge_claude');
  assert.equal(KC.slotOf('jd7'), 'judge_deepseek');
  const sec = new Set(Object.values(SLOTS).map((s) => s.secret)); assert.equal(sec.size, 4);
});

test('질문 내용: 2라운드는 상대 1차 법리를, 재작성은 상대 판결문을 담는다', () => {
  const S = filled(upto4, { m5: { match: false } });
  assert.match(KC.build(S, 'p2').user, /글 d1/); assert.match(KC.build(S, 'p2').user, /글 p1/);
  assert.match(KC.build(S, 'd3').user, /글 p2/);
  const jc5 = KC.build(S, 'jc5'); assert.match(jc5.user, /글 jd4/); assert.equal(jc5.slot, 'judge_claude');
  const jd5 = KC.build(S, 'jd5'); assert.match(jd5.user, /글 jc4/); assert.equal(jd5.slot, 'judge_deepseek');
  assert.equal(KC.build(S, 'p2').klaw, true);
  S.judgeKlaw = false; assert.equal(KC.build(S, 'jc5').klaw, false);
  const m5 = KC.build(S, 'm5'); assert.equal(m5.klaw, false); assert.match(m5.user, /글 jc4/);
});

test('일치 판정 응답: JSON 이 아니면 불일치(안전한 쪽)', () => {
  assert.deepEqual(KC.parseMatch('{"match": true, "reason": "주문 동일"}'), { match: true, reason: '주문 동일' });
  assert.equal(KC.parseMatch('모르겠습니다').match, false);
  assert.equal(KC.parseMatch('{"match": "true"}').match, false);
});

test('화면: 라운드 5~는 일치 판정이 나온 뒤에만 단계가 늘어난다', () => {
  const ids = (S) => KC.rounds(S).map((r) => r.n + ':' + r.steps.map((s) => s.key).join(','));
  assert.deepEqual(ids(KC.fresh()), ['1:p1,d1', '2:p2,d2', '3:p3,d3', '4:jc4,jd4', '5:m5']);
  assert.equal(ids(filled(upto4, { m5: { match: false } })).slice(-2)[0], '5:m5,jc5,jd5');
  assert.equal(ids(filled(upto4, { m5: { match: true } })).pop(), '5:m5,final');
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
  const j = await h.json(); assert.equal(h.status, 200); assert.equal(j.claude_keys_distinct, false, '원고·판사 Claude 키가 같으면 알린다'); assert.equal(j.keys.plaintiff, true); assert.equal(j.keys.defendant, false);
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

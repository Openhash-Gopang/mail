/**
 * tests/plandb.test.mjs — 일머리 SP ↔ 계획서 DB 연결 (2026-12-05)
 * 실행: node --test tests/plandb.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const P = require('../plandb.js');
const html = readFileSync(new URL('../desktop.html', import.meta.url), 'utf8');

test('SP 답변의 ~~~plandb 블록을 떼어 내고, 깨진 블록·모르는 종류는 오류로 둔다', () => {
  const r = P.blockOf('끝났습니다.\n~~~plandb\n{"kind":"used"}\n~~~');
  assert.equal(r.rest, '끝났습니다.'); assert.deepEqual(r.spec, { kind: 'used' });
  assert.equal(P.blockOf('그냥 답').spec, null);
  assert.equal(P.blockOf('~~~plandb\n{깨짐\n~~~').spec.error, 'JSON');
  assert.equal(P.blockOf('~~~plandb\n{"kind":"delete"}\n~~~').spec.error, 'KIND');
});
test('계획서에서 DB 계획서(제목·판·id)를 읽는다', () => {
  const t = P.templateOf('## 수단\n- 계획서 DB 「민사 소송 소장 접수(전자소송)」 제2판(01x50syiry5y3x5) · 기준일 2026-12-05 · 대법원');
  assert.deepEqual(t, { title: '민사 소송 소장 접수(전자소송)', version: 2, id: '01x50syiry5y3x5' });
  assert.equal(P.templateOf('계획서 DB 「x」 제1판 기준'), null, 'id 가 없으면 없는 것으로');
  assert.equal(P.templateOf(''), null);
});
test('검색 결과를 SP 입력으로: 있으면 단계와 id, 없으면 최종본을 내라는 안내, 실패면 올리지 말라는 안내', () => {
  const hit = P.noteFor({ status: 'hit', procedures: [{ id: '01x50syiry5y3x5', title: '민사 소송', version: 1, agency: '대법원', needs_recheck: true, steps: [{ seq: 1, actor: 'user', action: '로그인', site: '전자소송', kind: '기타' }, { seq: 2, actor: 'helper', action: '소장 제출', kind: '제출' }] }] });
  for (const x of ['제1판(01x50syiry5y3x5)', '1. 로그인 (사람 · 전자소송 · 기타)', '2. 소장 제출 (나비 AI · 제출)', '확인한 지 오래됨']) assert.ok(hit.includes(x), x);
  assert.ok(P.noteFor({ status: 'miss', procedures: [] }).includes('kind=final'));
  assert.ok(P.noteFor(null).includes('올리는 일은 하지 않는다'));
});
test('올릴 요청: final 은 템플릿 없이, used·change 는 DB 계획서 id 가 있어야 한다', () => {
  const tpl = { title: 'x', version: 1, id: '01x50syiry5y3x5' };
  assert.equal(P.requestFor({ kind: 'final', procedure: { title: 't' } }, null).path, '/procedures/final');
  assert.equal(P.requestFor({ kind: 'used' }, tpl).path, '/procedures/used');
  assert.deepEqual(P.requestFor({ kind: 'used' }, tpl).body, { template_id: tpl.id });
  const c = P.requestFor({ kind: 'change', changes: [{ op: 'set', seq: 1, set: { site: 'a' } }] }, tpl);
  assert.equal(c.path, '/procedures/change'); assert.equal(c.body.template_id, tpl.id);
  assert.ok(P.requestFor({ kind: 'used' }, null).error);
  assert.ok(P.requestFor({ kind: 'change', changes: [] }, tpl).error);
  assert.ok(P.requestFor({ error: 'JSON' }, tpl).error);
  assert.equal(P.requestFor({ kind: 'final', procedure: { title: '목표 원문 같은 것', goal: '내 사건' } }, null).body.goal, undefined, '본문은 procedure 만 담는다');
});
test('동의 글은 올라가는 것과 올라가지 않는 것을 말하고, 결과 글은 반영 건수를 말한다', () => {
  assert.match(P.consentText({ kind: 'final' }, null), /첫 계획서.*개인 자료는 올라가지 않습니다/);
  assert.match(P.consentText({ kind: 'change', changes: [1, 2] }, { title: '민사' }), /민사.*2건/);
  assert.match(P.resultText('/procedures/final', { ok: true, status: 'template_created', version: 1 }), /첫 계획서\(제1판\)/);
  assert.match(P.resultText('/procedures/final', { ok: true, status: 'template_exists', version: 3 }), /새로 만들지 않았습니다/);
  assert.match(P.resultText('/procedures/change', { ok: true, results: [{ triage: 'apply' }, { triage: 'verify' }, { triage: 'verify' }, { triage: 'ignore' }], applied: { version: 2 } }), /즉시 반영 1건 · 추후 검증 2건 · 무시 1건 — 계획서가 제2판/);
  assert.match(P.resultText('/procedures/change', { ok: true, results: [], reverted: { retired_version: 2, back_to: 1 } }), /제1판으로 복귀/);
  assert.match(P.resultText('/procedures/used', { ok: false, message: '로그인' }), /올리지 못했습니다: 로그인/);
});
test('화면 연결: SP 지침의 계획서 DB 절, 첫 말에서의 검색, 동의 카드, 올리기 경로', () => {
  assert.match(html, /<script src="plandb\.js\?v=/);
  assert.match(html, /\[계획서 DB\] 같은 일을 먼저 해 본 사람들의 계획서가/);
  for (const k of ['"kind":"final"', '{"kind":"used"}', '"kind":"change"', 'apply|verify|ignore', '직접 확인했을 때만(observed:true)']) assert.ok(html.includes(k), k);
  assert.match(html, /_org\.guide && !_guideCur\(\) && _org\.gt === 1/);
  assert.match(html, /PlanDb\.noteFor\(found\)/);
  assert.match(html, /const b = PlanDb\.blockOf\(t\); if \(b\.spec\) \{ t = b\.rest; _planDbAsk\(b\.spec\)/);
  assert.match(html, /yes\.textContent = '올리기'; no\.textContent = '올리지 않기'/);
  assert.match(html, /STALE_TEMPLATE/);
  assert.match(html, /제' \+ route\.basis\.version \+ '판\(' \+ String\(route\.basis\.id/, 'K-Compose 과제에도 계획서 DB 판과 id 가 남는다');
});

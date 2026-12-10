// 증거 SP(SP-KLAW-EVIDENCE) v0.1: SP 본문 · 엔진 호출 구성 · 워커 연결
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const KC = require('../manual/klaw-court-engine.js');
const SP = readFileSync(new URL('../ops/klaw-court/klaw_evidence_sp_v0_1.md', import.meta.url), 'utf8');
const WK = readFileSync(new URL('../ops/klaw-court/worker.js', import.meta.url), 'utf8');

test('증거 SP 본문: 명칭·한계·출력 블록', () => {
  assert.ok(SP.length > 3000);
  assert.match(SP, /증거 SP v0\.1/);
  assert.match(SP, /===증거계획===/);
  assert.match(SP, /===증거정리===/);
  assert.match(SP, /수정·삭제할 수 없고/);
  assert.match(SP, /최대 2회/);
});

const S = { overview: '임차인이 보증금 3천만원 반환을 청구한다.', ev: { plan: { issues: [{ id: 'E1', text: '보증금 지급' }], ranges: { plaintiff: [{ issue: 'E1', types: ['송금'] }], defendant: [] } }, resp: { p: '[협의 응답] 승인' }, sim: { p: [{ date: '2026-03-04', org: '[가상] 은행', title: '송금', summary: '3천만원 이체' }] } } };

test('엔진: 증거 SP 호출 구성(슬롯·evidence 플래그)', () => {
  const p = KC.build(S, 'evp'), n = KC.build(S, 'evn_p'), s = KC.build(S, 'evs_d'), j = KC.build(S, 'evj_p');
  assert.equal(p.slot, 'verify_claude'); assert.equal(p.evidence, true); assert.equal(p.klaw, false);
  assert.equal(n.slot, 'plaintiff'); assert.ok(!n.evidence);
  assert.equal(KC.build(S, 'evn_d').slot, 'defendant');
  assert.equal(s.slot, 'verify_claude'); assert.match(s.user, /\[가상\]/);
  assert.equal(j.evidence, true); assert.match(j.user, /1\. 2026-03-04/);
  assert.equal(KC.slotOf('evj_d', S), 'verify_claude');
  assert.ok(p.user.includes('임차인이 보증금'));
});

test('엔진: JSON 블록 파서와 기존 parseBlock 은 서로 영향 없음', () => {
  assert.deepEqual(KC.parseJsonBlock('앞말\n===증거정리===\n{"plaintiff":[{"no":1,"issue":"E1","degree":"직접","why":"x"}]}\n=====', '증거정리').plaintiff[0].issue, 'E1');
  assert.equal(KC.parseJsonBlock('===증거정리===\n{깨짐\n=====', '증거정리'), null);
  assert.equal(KC.parseBlock('===검증===\n오류: 2\n=====', '검증')['오류'], '2');
});

test('엔진: 증거 SP 연결 표시가 사건 관련 기록 문구에 들어간다', () => {
  const it = { rec: { at: Date.parse('2026-03-04T10:00:00+09:00'), summary: '3천만원 이체' }, orgName: '[가상] 은행', openhash: 'confirmed', ann: { issue: 'E1', degree: '직접' } };
  const t = KC.recordsText({ plaintiff: { items: [it], excluded: 0 } });
  assert.match(t, /증거 SP 연결: E1 직접/); assert.match(t, /\[가상\] 은행/);
});

test('워커: evidence 플래그를 전달하고 증거 SP 본문을 서버에서 붙인다', () => {
  assert.match(WK, /evidence: !!req\.evidence/);
  assert.match(WK, /klaw_evidence_sp_v0_2\.md/);
  assert.match(WK, /p\.evidence \? await evidenceText\(env, p\.domain\)/);
});

test('승인은 두 당사자의 합의 계약임을 SP·엔진 프롬프트가 명시한다', () => {
  assert.match(SP, /승인은 합의 계약이다/);
  assert.match(SP, /한쪽만 승인하면 합의는 성립하지 않으며/);
  const n = KC.build(S, 'evn_d');
  assert.match(n.system, /합의하는 계약/); assert.match(n.system, /"제외"하면 합의가 성립하지 않습니다/);
});

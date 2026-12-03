/**
 * tests/kseries.test.mjs — K-Series 진입(intent 경로 카드·승인, 새 과제 상의) (2026-12-04)
 * 실행: node --test tests/kseries.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const K = require('../kseries.js');
const html = readFileSync(new URL('../desktop.html', import.meta.url), 'utf8');
const hub = readFileSync(new URL('../hub.js', import.meta.url), 'utf8');

test('intent 경로 판정: stage 는 intent|compose 만', () => {
  assert.ok(K.isIntentRoute({ type: 'intent', stage: 'compose' }));
  assert.ok(K.isIntentRoute({ type: 'intent', stage: 'intent' }));
  assert.ok(!K.isIntentRoute({ type: 'intent', stage: 'execute' }));
  assert.ok(!K.isIntentRoute({ type: 'doc' })); assert.ok(!K.isIntentRoute(null));
});
test('카드 제목·승인 말', () => {
  assert.match(K.cardTitle({ type: 'intent', stage: 'compose' }), /진행할까요/);
  assert.match(K.cardTitle({ type: 'intent', stage: 'intent' }), /맞나요/);
  assert.equal(K.cardTitle({ type: 'kmail' }), '');
  assert.match(K.approveText({ goal: '법인 설립' }), /법인 설립/);
  assert.match(K.approveText({}), /진행해 주세요/);
});
test('상의 입력창 채움: 목표 + 정리 결과, 목표가 없으면 비움', () => {
  assert.equal(K.consultPrefill('상표 출원', ''), '상표 출원');
  assert.match(K.consultPrefill('상표 출원', '1. 선행 조사'), /\[목표 정리 결과\]\n1\. 선행 조사/);
  assert.equal(K.consultPrefill('', '내용'), '');
  assert.ok(K.consultPrefill('a', 'x'.repeat(5000)).length < 1400);
});
test('desktop.html: intent 경로 카드, intent_done 전송, 상의는 force_intent, 바로 만들기·예시 메뉴는 그대로', () => {
  assert.match(html, /kseries\.js/);
  assert.match(html, /intent_done: !!_navRoute\.intentGoal/);
  assert.match(html, /KSeries\.isIntentRoute\(route\)\) \{/);
  assert.match(html, /function _navIntentCard\(route\)/);
  assert.match(html, /startGuide: \(goal\) => \{ _guideOpen\(null\); _hubPrefill\(goal\); _guideKSeries\(goal\); \}/);
  assert.match(html, /force_intent: true/);
  assert.ok(!/createCase[^\n]*force_intent/.test(html));
  assert.match(hub, /H\.createCase\(name, \{ title: \$\('nt-goal'\)\.value/);   // 바로 만들기: 변경 없음(K-Intent 제외)
});
test('단계 계획: hasSteps·nextCardTitle, 화면은 승인 시 _navKStep 으로 kexecute 를 보낸다', () => {
  assert.ok(K.hasSteps({ type: 'intent', stage: 'compose', steps: [{ seq: 1 }] }));
  assert.ok(!K.hasSteps({ type: 'intent', stage: 'compose', steps: [] }));
  assert.ok(!K.hasSteps({ type: 'intent', stage: 'intent', steps: [{}] }));
  assert.match(K.nextCardTitle({ index: 0, total: 3, mode: 'helper', next: true }), /1\/3.*도우미 작업이 끝났으면/);
  assert.equal(K.nextCardTitle({ index: 2, total: 3, next: false }), '');
  assert.match(html, /KSeries\.hasSteps\(route\)\) await _navKStep\(route\.steps, 0\)/);
  assert.match(html, /messages: \[\{ role: 'user', content: '승인한 계획의 .*kexecute: \{ steps, index \}/);
});

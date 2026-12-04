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
  assert.match(html, /messages: \[\{ role: 'user', content: '승인한 계획의 .*kexecute: \{ steps, index \}/);
});
test('승인한 계획은 Task 로 등록되고 단계 실행·단일 업무는 Event 로 남는다', () => {
  assert.match(html, /function _navKPlanTask\(route\)/);
  assert.match(html, /KSeries\.hasSteps\(route\)\) \{ const tk = _navKPlanTask\(route\); await _navKStep\(route\.steps, 0, tk\); \}/);
  assert.match(html, /TaskEvents\.stepRun\(\{ task: task \|\| 'etc', seq: route\.kstep\.index \+ 1/);
  assert.match(html, /TaskEvents\.stepRun\(\{ task: 'etc', what: route\.goal \|\| route\.slot/);
});
test('TaskEvents.stepRun: 같은 Task 의 같은 단계는 한 번만, 완료로 적지 않는다', () => {
  const store = {}; globalThis.localStorage = { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = v; }, removeItem: k => { delete store[k]; } };
  const E = require('../task-events.js');
  const a = E.stepRun({ task: 'guide:g1', seq: 1, total: 2, what: '폐업신고', slot: '폐업신고서' });
  const b = E.stepRun({ task: 'guide:g1', seq: 1, total: 2, what: '폐업신고', slot: '폐업신고서' });
  assert.equal(a.event.id, b.event.id); assert.equal(E.forTask('guide:g1').length, 1);
  assert.match(a.event.how, /1단계|2단계 중 1단계/); assert.ok(!/완료했/.test(a.event.how));
  E.stepRun({ what: '단일 업무' }); assert.equal(E.forTask('etc').length, 1);
});
test('계획서 DB: 화면이 검색·새 과제 만들기를 호스트에 연결하고, K-Compose 과제에는 기준 계획서 판을 남긴다', () => {
  assert.match(html, /searchPlans: async \(q\) => \{ const r = await fetch\(PROXY \+ '\/procedures\/search\?q='/);
  assert.match(html, /startFromPlan: \(p\) => \{ const key = _navPlanTaskFromProcedure\(p\)/);
  assert.match(html, /route\.basis \? ' \(계획서 DB/);
});

// display-clean.js — 보이는 모든 AI 글이 지나는 중앙 정화기(2026-12-06)
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { clean } = require('../display-clean.js');
test('알려진 표식은 모두 지운다', () => {
  for (const t of ['[NEXT_STEP: a]', '[INTERNAL: a]', '[ASK]', '[EXPERT: physician]', '[AGENT_TASK: slot=a; goal=b]', '[DOC_EDIT: {"a":1}]', '[GWP: kmail]', '[KMAIL: x]', '[CALL_KINTENT: x]', '[HANDOFF_TO_ICHAT: x]', '[DOC_HANDBACK: reason=cancel]', '[FEEDBACK: kind=bug]'])
    assert.equal(clean('본문 ' + t + ' 끝'), '본문  끝'.replace('  ', ' ').replace('본문 끝', '본문  끝'), t);
});
test('대소문자·공백·전각 괄호 변형도 지운다', () => {
  for (const t of ['[next_step: a]', '［NEXT_STEP: a］', '[ NEXT_STEP : a ]', '[Next_Step: a]', '[NEXT_STEP：a]']) assert.ok(!/next_step/i.test(clean('가 ' + t + ' 나')), t);
});
test('목록에 없는 새 내부 표식도 대문자_밑줄 이름이면 지운다', () => {
  assert.equal(clean('답 [FUTURE_TAG: x] 끝'), '답  끝'.replace('  ', '  '));
  assert.ok(!/FUTURE_TAG/.test(clean('[FUTURE_TAG]')));
});
test('중첩 대괄호·줄바꿈이 든 표식과 닫히지 않은 표식', () => {
  assert.equal(clean('[AGENT_TASK: slot=a; goal=b [c] d] 완료'), '완료');
  assert.equal(clean('[NEXT_STEP: 줄\n바꿈] 본문'), '본문');
  assert.equal(clean('답 [NEXT_STEP: 열린'), '답');
});
test('일반 대괄호 글·소문자 일반 단어는 남긴다', () => {
  for (const t of ['참고 [1] 와 [표 2]', '[참고] 사항', '[ask] 소문자 단어', '배열 [a, b]', '[PDF] 파일']) assert.equal(clean(t), t, t);
});
test('굵게·코드로 감싼 표식을 지운 뒤 빈 서식 기호가 남지 않는다', () => {
  assert.equal(clean('**[NEXT_STEP: a]** 본문'), '본문');
  assert.equal(clean('`[NEXT_STEP: a]` 본문'), '본문');
});
test('보이지 않는 글자를 끼워 숨긴 표식도 지운다', () => {
  assert.ok(!/NEXT_STEP/.test(clean('[NEXT​_STEP: a] 본문')));
});
test('null·빈 값', () => { assert.equal(clean(null), ''); assert.equal(clean(undefined), ''); assert.equal(clean(''), ''); });

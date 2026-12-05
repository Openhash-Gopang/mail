import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const d = readFileSync(new URL('../desktop.html', import.meta.url), 'utf8');

test('도구 방식(2026-12-06): 도우미 경로는 한 함수로 — 바로 오는 경우와 확인 카드 승인 뒤 오는 경우가 같다', () => {
  assert.match(d, /async function _navRunAgent\(route, text, reply\)/);
  assert.match(d, /await _navRunAgent\(route, text, data\.reply\)/);
  assert.match(d, /route\.type === 'agent'\) \{ {3}\/\/ 확인 카드에서 "맡기기"[\s\S]{0,200}await _navRunAgent\(route, text, ''\)/);
});
test('서버로 가는 글은 가리고, 방식(mode)은 평가용으로만 바꿀 수 있다', () => {
  assert.match(d, /messages: _navRoute\.msgs\.map\(m => \(\{ role: m\.role, content: _mk\(m\.content\)\.text \}\)\)/);
  assert.match(d, /mode: window\._naviAssistMode \|\| undefined/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const { shouldSuggest } = createRequire(import.meta.url)('../call-suggest.js');
const ok = { callable: true, off: false };
const unsure = '건축허가 신청 절차는 지자체마다 조금씩 다르므로, 정확한 서류와 기간은 해당 부서에 직접 확인하시는 것이 좋습니다.';
test('막힌 답(확인 필요·기관마다 다름·직접 문의)에서만 권한다', () => {
  assert.equal(shouldSuggest(unsure, ok), true);
  assert.equal(shouldSuggest('수수료와 처리 기간은 기관마다 다를 수 있어 정확한 금액은 담당 부서에 문의하셔야 합니다.', ok), true);
  assert.equal(shouldSuggest('여권 발급은 신분증과 사진 1매를 가지고 구청에서 신청하시면 됩니다. 보통 일주일쯤 걸립니다.', ok), false);
  assert.equal(shouldSuggest('확인이 필요합니다.', ok), false);   // 너무 짧은 글
});
test('전화를 쓸 수 없거나, 거절했거나, 이미 전화를 말한 글에는 권하지 않는다', () => {
  assert.equal(shouldSuggest(unsure, { callable: false }), false);
  assert.equal(shouldSuggest(unsure, { callable: true, off: true }), false);
  assert.equal(shouldSuggest(unsure + ' 제가 전화로 대신 확인해 드릴 수 있습니다.', ok), false);
  assert.equal(shouldSuggest('전화 준비 카드를 띄웁니다. 기관마다 다를 수 있어 확인이 필요합니다. 아래 카드를 확인해 주세요.', ok), false);
});
test('연달아 권하지 않는다 — 말 6번(주고받음 3번) 안에서는 한 번만', () => {
  assert.equal(shouldSuggest(unsure, { ...ok, turn: 2, lastTurn: 0 }), false);
  assert.equal(shouldSuggest(unsure, { ...ok, turn: 6, lastTurn: 0 }), true);
  assert.equal(shouldSuggest(unsure, { ...ok, turn: 2 }), true);
});
test('화면 연결: 일반 답 뒤에만 제안하고, 되묻기·서비스 안내 뒤에는 하지 않으며, 거절하면 끈다', () => {
  const h = readFileSync(new URL('../desktop.html', import.meta.url), 'utf8');
  assert.match(h, /call-suggest\.js/);
  assert.match(h, /if \(!route\.asking && !route\.service\) _navCallSuggest\(reply\)/);
  assert.match(h, /no\.onclick = \(\) => \{ CallSuggest\.setOff\(\)/);
  assert.match(h, /방금 내용을 해당 기관에 전화해서 확인해 줘/);
  const f = h.slice(h.indexOf('function _navCallSuggest('), h.indexOf('function _navCallCard('));
  assert.ok(!/innerHTML/.test(f));
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { findPhones } = require('../call-phone.js');
const idx = {
  a: { n: '제주시청 도시건설국 건축과', t: '064-728-3650' },
  b: { n: '제주시청 도시건설국 도시계획과', t: '064-728-3510' },
  c: { n: '서귀포시청 건축과', t: '064-760-3000' },
  d: { n: '제주시청 건축과 민원실', t: '' },
  '0647283777': { n: '제주시청 허가민원과', k: '시청 아래 국·과' },
  '0647103020': { n: '농축산식품국', k: '제주특별자치도청 · 실국', t: '064-710-3020' },
};
test('기관·부서 이름으로 번호를 찾는다(서귀포·번호 없는 항목은 제외)', () => {
  const r = findPhones(idx, '제주시청', '건축과');
  assert.ok(r.length >= 1); assert.equal(r[0].phone, '064-728-3650'); assert.equal(r[0].exact, true);
});
test('기관 이름이 "제주시"여도, 부서가 없어도 후보를 준다', () => {
  assert.equal(findPhones(idx, '제주시', '건축과')[0].phone, '064-728-3650');
  assert.ok(findPhones(idx, '제주시청', '').length >= 2);
  assert.deepEqual(findPhones(idx, '없는기관', '없는과'), []);
  assert.deepEqual(findPhones(null, '제주시청', '건축과'), []);
});
test('카드: 번호를 채우되 확인 필요를 알리고, 직접 입력도 남긴다', () => {
  const h = readFileSync(new URL('../desktop.html', import.meta.url), 'utf8');
  assert.match(h, /call-phone\.js/); assert.match(h, /CallPhone\.findPhones/); assert.match(h, /확인이 필요합니다/); assert.match(h, /직접 입력해 주세요/);
});
test('t 가 없으면 코드(숫자)를 전화번호로 쓰고, 소속(k)에서 기관을 찾는다', () => {
  assert.equal(findPhones(idx, '제주시청', '허가민원과')[0].phone, '064-728-3777');
  assert.equal(findPhones(idx, '제주특별자치도청', '농축산식품국')[0].phone, '064-710-3020');
});
test('실제 기관 목록(hondi)에서 제주시청 건축과 → 064-728-3650', () => {
  let j; try { j = JSON.parse(readFileSync('/home/claude/hondi/assets/agency-codes.json', 'utf8')); } catch (e) { return; }
  const r = findPhones(j, '제주시청', '건축과'); assert.equal(r[0].phone, '064-728-3650'); assert.equal(r[0].exact, true);
});

// K-Law 방법론(klaw_v19_0.md) 압축 불변 항목 시험.
// 기준선은 ops/klaw-court/klaw_v19_invariants.json (압축 전 원문에서 gen-klaw-invariants.mjs 로 추출).
// 규칙·공리·STEP 번호, 서식, 고정 태그, 감점 수치가 하나라도 사라지면 실패한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const sp = readFileSync('ops/klaw-court/klaw_v19_0.md', 'utf8');
const inv = JSON.parse(readFileSync('ops/klaw-court/klaw_v19_invariants.json', 'utf8'));
const sec = (h) => { const i = sp.indexOf(h); assert.ok(i >= 0, h + ' 없음'); const j = sp.indexOf('\n## ', i + 3); return sp.slice(i, j < 0 ? undefined : j); };
const missing = (arr, has) => arr.filter((x) => !has(x));

test('불변: 강제규칙 번호', () => {
  assert.deepEqual(missing(inv.ruleIds, (id) => sp.includes('**[' + id + ']')), []);
});
test('불변: 공리 번호', () => {
  assert.deepEqual(missing(inv.axiomIds, (id) => sp.includes('**공리 ' + id + ' [')), []);
});
test('불변: 출력 서식 A-1~A-12', () => {
  assert.deepEqual(missing(inv.formats, (id) => sp.includes('- **[' + id + ']')), []);
  assert.equal(inv.formats.length, 12);
});
test('불변: 고정 출력 태그(백틱)', () => {
  assert.deepEqual(missing(inv.tags, (t) => sp.includes('`' + t + '`')), []);
});
test('불변: 제0부·0-B·0-C 조항 번호와 STEP 항목 번호', () => {
  assert.deepEqual(missing(inv.sections, (id) => sp.includes('**' + id + '.')), []);
  assert.deepEqual(missing(inv.steps, (id) => sp.includes('**' + id)), []);
});
test('불변: 감점 수치·확신도·제3부·부록 C 수치', () => {
  assert.deepEqual(missing(inv.deductions, (d) => sp.replace(/\s+/g, '').includes(d)), []);
  const c = sec('## 부록 C'), p3 = sec('## 제3부');
  assert.deepEqual(missing(inv.appendixCNums, (n) => c.includes(n)), []);
  assert.deepEqual(missing(inv.part3Nums, (n) => p3.includes(n)), []);
});
test('불변: 참조 무결성 — 본문이 가리키는 규칙 번호는 실제로 존재', () => {
  const ids = new Set([...inv.ruleIds, '8']);   // 규칙 8 은 공리 G 에 통합·삭제됐다고 본문에 명시
  const bad = [...sp.matchAll(/규칙 (\d+(?:-\d+)?)(?![\d-])/g)].map((m) => m[1]).filter((n) => !ids.has(n));
  assert.deepEqual([...new Set(bad)], []);
});

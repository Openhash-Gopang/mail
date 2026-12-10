import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire(import.meta.url);
const L = require('../klaw-latest.js');

test('K-Law 최신 버전 고르기: 가장 높은 주·부 번호, 증거 SP 등은 제외', () => {
  const names = ['klaw_v18_2.md', 'klaw_v19_0.md', 'klaw_v19_1.md', 'klaw_v9_9.md', 'klaw_evidence_sp_v0_2.md', 'kmed_v1_0.md', 'klaw_v19_10.md', 'worker.js'];
  assert.deepEqual(L.pick(names), { ver: '19.10', file: 'klaw_v19_10.md' });
  assert.deepEqual(L.pick(names.map((name) => ({ name }))), { ver: '19.10', file: 'klaw_v19_10.md' });
  assert.equal(L.pick(['kmed_v1_0.md']), null);
});

test('저장소의 방법론 파일 중 최신이 워커의 기본 주소와 같다', () => {
  const files = fs.readdirSync(new URL('../ops/klaw-court/', import.meta.url));
  const latest = L.pick(files);
  const worker = fs.readFileSync(new URL('../ops/klaw-court/worker.js', import.meta.url), 'utf8');
  assert.ok(worker.includes('ops/klaw-court/' + latest.file), '워커 DEFAULT_SP_URL 이 최신 방법론(' + latest.file + ')을 가리켜야 한다');
});

test('제목 오른쪽 단추 셋과 링크 대상', () => {
  const rail = fs.readFileSync(new URL('../naviweb-rail.js', import.meta.url), 'utf8');
  assert.match(rail, /manual\/klaw-method\.html/); assert.match(rail, /manual\/klaw-design-basis\.html/); assert.match(rail, /manual\/klaw-field-test\.html/);
  for (const f of ['klaw-method', 'klaw-design-basis', 'klaw-field-test']) assert.ok(fs.existsSync(new URL('../manual/' + f + '.html', import.meta.url)));
});

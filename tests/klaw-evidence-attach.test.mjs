import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const K = require('../manual/klaw-court-engine.js');
const html = fs.readFileSync('manual/naviweb-klaw.html', 'utf8');
const sp = fs.readFileSync('ops/klaw-court/klaw_evidence_sp_v0_2.md', 'utf8');
const wk = fs.readFileSync('ops/klaw-court/worker.js', 'utf8');

test('버튼 문구와 직접 첨부 버튼', () => {
  assert.match(html, /원고 데이터 금고\(PDV\)/);
  assert.match(html, /피고 데이터 금고\(PDV\)/);
  assert.equal((html.match(/증거를 직접 첨부<input/g) || []).length, 2);
  assert.match(html, /id="evphys"/);
});
test('증거 SP v0.2: 8·9절과 출력 블록', () => {
  for (const t of ['===증거분석===', '===증거종합===', '===물증정리===', '판단 불가']) assert.ok(sp.includes(t), t);
});
test('엔진: 첨부 분석·종합·물증 프롬프트', () => {
  const S = { overview: '분쟁', ev: { cur: { side: 'plaintiff', meta: { name: 'a.pdf', hash: 'ab'.repeat(32) }, desc: '설명' } } };
  assert.equal(K.build(S, 'eva_p').slot, 'verify_claude');
  S.attach = { plaintiff: [{ name: 'a.pdf', hash: 'cd'.repeat(32), ana: { title: '계약서', facts: ['x'], issues: [], auth: { grade: '신빙 징후', limits: [] } } }] };
  assert.ok(K.build(S, 'evt_p').user.includes('계약서'));
  S.ev.cur = { side: 'defendant', phys: { name: '렌치', desc: 'd', photos: 0 } };
  assert.ok(K.build(S, 'evx').user.includes('렌치'));
  assert.ok(K.attachText(S).includes('[미검증]'));
  assert.equal(K.attachText({}), '');
});
test('워커: 첨부 검증', () => {
  assert.match(wk, /attachments_too_large/);
  assert.match(wk, /attachments_unsupported/);
  assert.match(wk, /klaw_evidence_sp_v0_2\.md/);
});
test('물리적 증거: 제목 단추만 보이고 양식은 slide-out 패널 안에 있다', () => {
  const m = /id="phToggle"[\s\S]*?id="phPanel"[\s\S]*?id="phName"[\s\S]*?id="phList"/.exec(html);
  assert.ok(m, '단추 → 패널 → 입력 → 목록 순서');
  assert.match(html, /aria-controls="phPanel"/);
});
test('가상 첨부 증거 시뮬레이션: 단추 둘과 모델 호출 없는 흐름', () => {
  assert.equal((html.match(/data-evsim="(plaintiff|defendant)"/g) || []).length, 2);
  const f = /async function evSimAttach[\s\S]*?\n\}\n/.exec(html)[0];
  assert.ok(!/callModel|evCall/.test(f));
  assert.match(html, /\[가상\] 보일러 고장 사진/);
});

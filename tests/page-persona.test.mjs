// 페이지별 전문가 페르소나(2026-12-11): K-Law 가상 재판 = 변호사 AI, K-Intel 가상 심사 = 변리사 AI
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const src = readFileSync(new URL('../infra-sp.js', import.meta.url), 'utf8');
const desk = readFileSync(new URL('../desktop.html', import.meta.url), 'utf8');
const win = {}; vm.runInNewContext(src, { window: win });
const SP = win.InfraSP;
test('InfraSP.pageCfg: klawcourt → 변호사 SP, kintel → 변리사 SP, 그 밖은 null', () => {
  const l = SP.pageCfg('klawcourt'), p = SP.pageCfg('kintel');
  assert.equal(l.sp, 'SP_lawyer'); assert.equal(l.label, '변호사 AI');
  assert.equal(p.sp, 'SP_patent-attorney'); assert.equal(p.label, '변리사 AI');
  assert.ok(p.key.startsWith('page:') && l.key !== p.key);
  assert.match(p.greeting, /변리사/); assert.match(p.greeting, /지식재산처 기관 AI/);
  assert.equal(SP.pageCfg('bank'), null); assert.equal(SP.pageCfg('home'), null);
  assert.equal(SP.cfg('klaw').sp.startsWith('inline:klaw'), true, '기존 인프라 SP 는 그대로');
});
test('desktop: 화면을 옮길 때 pageCfg 가 있으면 그 대화창을 연다', () => {
  assert.match(desk, /InfraSP\.pageCfg \? InfraSP\.pageCfg\(name\)/);
  assert.match(desk, /InfraHost\.enter\(pc\)/);
});

test('K-Intel 대화창: 화면 상태 자동 첨부·서식 블록 처리·도우미 호출이 연결된다(2026-12-11)', async () => {
  const { readFileSync } = await import('node:fs');
  const host = readFileSync(new URL('../infra-host.js', import.meta.url), 'utf8');
  const kd = readFileSync(new URL('../kintel-dialog.js', import.meta.url), 'utf8');
  const dt = readFileSync(new URL('../desktop.html', import.meta.url), 'utf8');
  assert.match(host, /cfg\.wrap/); assert.match(host, /cfg\.onReply/);
  assert.match(dt, /kintel-dialog\.js/); assert.match(dt, /KintelDialog\.hooks\(\)/);
  for (const w of ['화면 상태', '다음 차례', '~~~kintel-fill', '~~~kintel-agent', 'NaviAgent.queue', '되돌리기', 'KIPRIS']) assert.ok(kd.includes(w), w);
  assert.match(kd, /주민등록|제출·저장하지 마세요/, '도우미 목표에 제출 금지');
});

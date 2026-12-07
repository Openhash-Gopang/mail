import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const rd = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');

test('계획서(계획·결과 탭)는 구글 플레이 콘솔 대시보드 모양으로 그린다', () => {
  const js = rd('task-home.js');
  assert.match(js, /function planDashHtml\(/);
  for (const c of ['pd-title', 'pd-h', 'pd-card', 'pd-bar', 'pd-cnt', 'pd-steps', 'pd-step']) assert.ok(js.includes(c), c);
  assert.match(js, /planDashHtml\(p, today, isOver\(r\)\)/);
  assert.match(js, /<details class="pd-raw">/);   // 원문은 접어 둔다
});
test('desktop.html 에 .pd 모양 규칙이 있고 task-home.js 버전을 올렸다', () => {
  const h = rd('desktop.html');
  for (const c of ['.pd-title{', '.pd-card{', '.pd-bar{', '.pd-step::before{', '.pd-mk.done']) assert.ok(h.includes(c), c);
  assert.match(h, /task-home\.js\?v=20261207a/);
});
test('할 일 줄은 기존 완료 표시 동작(data-act="todo")을 그대로 쓴다', () => {
  assert.match(rd('task-home.js'), /class="pd-go" data-act="todo" data-line=/);
});

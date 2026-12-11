import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const html = fs.readFileSync(new URL('../desktop.html', import.meta.url), 'utf8');
const card = html.slice(html.indexOf('function _navCallSaveMemo'), html.indexOf('// 도우미에게 맡기는 경로'));

test('나비 대화창: 서버에 전화 기능을 알리고 call 경로를 카드로 그린다', () => {
  assert.match(html, /helper: !!_agentInfo, callable: true,/);
  assert.match(html, /route\.type === 'call'[\s\S]{0,400}_navCallCard\(route\)/);
});

test('전화 카드: 서버·AI 로 가는 것은 녹음과 질문뿐 — 전화번호는 tel: 로만 쓰고 보내지 않는다', () => {
  assert.match(card, /window\.location\.href = 'tel:'/);
  const body = /body: JSON\.stringify\(\{([^}]*)\}\)/.exec(card);
  assert.ok(body && /audio: b64/.test(body[1]) && /task/.test(body[1]) && !/num|phone|tel/i.test(body[1]));
  assert.match(card, /\/call\/recording-upload/);
});

test('전화 카드: 사용자 글은 textContent 로만 넣는다(innerHTML 없음), 저장은 사용자가 누를 때만', () => {
  assert.ok(!/innerHTML/.test(card));
  assert.match(card, /save\.onclick = \(\) => \{[^}]*_navCallSaveMemo/);
  assert.equal((card.match(/_navCallSaveMemo\(/g) || []).length, 2);   // 정의 1 + 저장 버튼 1
});

test('전화 카드: 10MB 초과 파일은 올리지 않는다', () => {
  assert.match(card, /f\.size > 10 \* 1024 \* 1024/);
});

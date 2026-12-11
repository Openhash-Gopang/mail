import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const html = fs.readFileSync(new URL('../desktop.html', import.meta.url), 'utf8');
const card = html.slice(html.indexOf('function _navCallSaveMemo'), html.indexOf('// 도우미에게 맡기는 경로'));

test('나비 대화창: 서버에 전화 기능을 알리고 call 경로를 카드로 그린다', () => {
  assert.match(html, /helper: !!_agentInfo, callable: true,/);
  assert.match(html, /route\.type === 'call'[\s\S]{0,400}_navCallCard\(route\)/);
});

test('전화 카드: 사용자가 직접 입력한 번호는 보내지 않고, 웹에서 찾아 바꾸지 않은 번호만 보낸다(통화 확인 시 서버가 기록)', () => {
  assert.match(card, /window\.location\.href = 'tel:'/);
  assert.match(card, /phoneSrc === 'web' && phoneMeta && num\.value === phonePicked/);   // 보내는 조건
  assert.match(card, /phoneSource: 'web'/);
  assert.match(card, /num\.addEventListener\('input'[^\n]*phoneSrc = 'user'/);   // 고치면 출처가 사용자 입력으로 바뀐다
  assert.match(card, /\/call\/recording-upload/); assert.match(card, /\/call\/find-phone/);
});

test('전화 카드: 사용자 글은 textContent 로만 넣는다(innerHTML 없음), 저장은 사용자가 누를 때만', () => {
  assert.ok(!/innerHTML/.test(card));
  assert.match(card, /save\.onclick = \(\) => \{[^}]*_navCallSaveMemo/);
  assert.equal((card.match(/_navCallSaveMemo\(/g) || []).length, 2);   // 정의 1 + 저장 버튼 1
});

test('전화 카드: 10MB 초과 파일은 올리지 않는다', () => {
  assert.match(card, /f\.size > 10 \* 1024 \* 1024/);
});

// 홈 대화창 "메뉴 열기" 명령(_navOpenMenu) — desktop.html 에서 함수를 떼어 와 시험한다(2026-12-05)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const html = fs.readFileSync(new URL('../desktop.html', import.meta.url), 'utf8');
const src = html.slice(html.indexOf('const _NAV_MENU_ALIAS'), html.indexOf('async function _csSendHome'));
function make() {
  const items = ['일머리', '간단한 소개', '통계', '내 데이터 금고', '은행'].map(label => ({ label, clicked: 0 }));
  globalThis.document = { querySelectorAll: () => items.map(it => ({ getAttribute: k => (k === 'data-label' ? it.label : null), querySelector: () => null, title: '', click() { it.clicked++; } })) };
  const f = new Function(src + '; return _navOpenMenu;')();
  return { f, items };
}
test('길잡이는 일머리 메뉴로 열린다', () => { const { f, items } = make(); assert.equal(f('길잡이 메뉴 열어 줘'), '일머리'); assert.equal(items[0].clicked, 1); });
test('이름이 딱 맞으면 메뉴 낱말 없이도 열린다', () => { const { f } = make(); assert.equal(f('은행 열어줘'), '은행'); assert.equal(f('금고 열어 줘'), '내 데이터 금고'); });
test('일부만 맞는 말은 "화면"처럼 분명히 말해야 열린다', () => { const { f } = make(); assert.equal(f('데이터 금고 화면 열어 줘'), '내 데이터 금고'); assert.equal(f('데이터 보여 줘'), ''); });
test('일반 요청은 가로채지 않는다', () => { const { f, items } = make(); assert.equal(f('서류 보여 줘'), ''); assert.equal(f('오늘 날씨 알려줘'), ''); assert.ok(items.every(i => i.clicked === 0)); });

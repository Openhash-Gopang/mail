import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');

test('계정 메뉴: ⋮ 설정을 가리키는 아이디 안내 단락을 지운다', () => {
  assert.match(read('desktop.html'), /querySelectorAll\('p\.hub-note'\)[^\n]*indexOf\('⋮'\) >= 0\) p\.remove\(\)/);
});

test('왼쪽 위 소개 단추: 글자는 태스크 메뉴와 같은 15px, 화살표는 오른쪽', () => {
  const html = read('desktop.html');
  assert.match(html, /\.side-intro\{[^}]*font-size:15px/);
  assert.match(html, /\.side-nav \.nav-btn\{border-radius:0;padding:11px 22px;font-size:15px/);
  assert.match(html, /id="side-intro"[^\n]*<polyline points="9 6 15 12 9 18"\/>/);
});

test('계정 메뉴: 언어·국가 선택은 이름 줄과 선택값 줄의 두 줄로 보인다', () => {
  const html = read('desktop.html'), js = read('assets/i18n.js');
  assert.match(js, /class="lp-two" aria-hidden="true"><span class="lp-k"><\/span><span class="lp-v">/);
  assert.match(js, /\.lp-k'\)\.textContent = t\('언어·국가 선택'\)/);
  assert.match(html, /\.lp-cur,\.lp-two\{display:none\}/);   // 위쪽 줄의 지구본 단추에는 글자가 없다
  assert.match(html, /\.hub-extra \.lp-two\{display:flex;flex-direction:column/);
  assert.ok(!html.includes('.lp-btn::after{content:attr(aria-label)'));
  assert.match(html, /<script src="assets\/i18n\.js\?v=20261129a"><\/script>/);
});

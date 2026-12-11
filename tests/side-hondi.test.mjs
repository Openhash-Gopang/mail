import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const html = readFileSync(new URL('../desktop.html', import.meta.url), 'utf8');
test('혼디넷 외부 링크는 도움말과 소개의 XO Korea 오른쪽에 붙는다', () => {
  const a = html.match(/<a class="side-hondi"[^>]*>/)[0];
  assert.match(a, /href="https:\/\/hondi\.net"/);
  assert.match(a, /target="_blank"/);
  assert.match(a, /rel="noopener noreferrer"/);
  assert.match(html, /<span>혼디넷<\/span>/);
  assert.match(html, /class="sh-ext"/);
  const brand = html.match(/<div class="side-brand">([\s\S]*?)<\/div>\s*<div id="side-hondi-hold"/)[1];
  assert.ok(!brand.includes('side-hondi'), '맨 위 로고 줄에는 혼디넷이 없다');
  assert.ok(brand.includes('nw-logo-home') && !brand.includes('navi-icon-96.png'), '로고 자리는 홈 아이콘');
  const rail = readFileSync(new URL('../naviweb-rail.js', import.meta.url), 'utf8');
  assert.match(rail, /pr\.appendChild\(xo\); pr\.appendChild\(hn\)/);
});
test('나비 아이콘 위로 가도 메뉴가 닫히지 않는다: #navi-home-logo 를 메뉴의 일부로 본다', () => {
  assert.match(html, /el\.closest\('#navi-home-logo'\)/);
  assert.match(html, /nav\.addEventListener\('mouseleave', \(e\) => \{ if \(inMenu\(e\.relatedTarget\)\) return; snClose\(\); \}\)/);
  assert.match(html, /document\.addEventListener\('mouseover'[\s\S]{0,200}snOpen\(\)/);
});

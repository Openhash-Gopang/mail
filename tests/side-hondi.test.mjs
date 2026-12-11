import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const html = readFileSync(new URL('../desktop.html', import.meta.url), 'utf8');
test('혼디넷 외부 링크는 홈 하단 XO Korea 오른쪽에 간격을 두고 놓인다', () => {
  const xo = html.match(/<div class="home-xo">([\s\S]*?)<\/div>/)[1];
  const a = xo.match(/<a class="home-hondi"[^>]*>/)[0];
  assert.match(a, /href="https:\/\/hondi\.net"/);
  assert.match(a, /target="_blank"/);
  assert.match(a, /rel="noopener noreferrer"/);
  assert.ok(xo.indexOf('XO Korea') < xo.indexOf('home-hondi'));
  assert.match(xo, /<span>혼디넷<\/span>/);
  assert.ok(!/side-hondi-hold/.test(html));
});
test('나비 아이콘 위로 가도 메뉴가 닫히지 않는다: #navi-home-logo 를 메뉴의 일부로 본다', () => {
  assert.match(html, /el\.closest\('#navi-home-logo'\)/);
  assert.match(html, /nav\.addEventListener\('mouseleave', \(e\) => \{ if \(inMenu\(e\.relatedTarget\)\) return; snClose\(\); \}\)/);
  assert.match(html, /document\.addEventListener\('mouseover'[\s\S]{0,200}snOpen\(\)/);
});

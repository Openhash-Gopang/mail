import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const html = readFileSync(new URL('../desktop.html', import.meta.url), 'utf8');
test('나비 아이콘 오른쪽에 혼디넷 외부 링크', () => {
  const brand = html.match(/<div class="side-brand">([\s\S]*?)<\/div>/)[1];
  assert.ok(brand.indexOf('side-logo') < brand.indexOf('side-hondi') && brand.indexOf('side-hondi') < brand.indexOf('side-intro'));
  const a = brand.match(/<a class="side-hondi"[^>]*>/)[0];
  assert.match(a, /href="https:\/\/hondi\.net"/);
  assert.match(a, /target="_blank"/);
  assert.match(a, /rel="noopener noreferrer"/);
  assert.match(brand, /혼디넷 →/);
  assert.match(brand, /class="sh-ext"/);
});

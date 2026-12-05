import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const html = readFileSync(new URL('../desktop.html', import.meta.url), 'utf8');
const doc = existsSync(new URL('../manual/naviweb-usage.html', import.meta.url)) ? readFileSync(new URL('../manual/naviweb-usage.html', import.meta.url), 'utf8') : '';

test('"간단한 소개" 메뉴는 "일머리" 메뉴 바로 위에 있다', () => {
  const a = html.indexOf('id="tab-btn-usage"'), b = html.indexOf('id="tab-btn-guidenav"');
  assert.ok(a > 0 && b > 0 && a < b);
  assert.equal(html.slice(a, b).split('<button').length - 1, 1, '두 메뉴 사이에 다른 메뉴가 없어야 한다');
  assert.match(html, /id="tab-btn-usage"[^>]*data-label="간단한 소개"[^>]*onclick="_switchTab\('usage'\)"/);
});

test('사용법 화면은 iframe 으로 문서를 처음 열 때 한 번 불러온다', () => {
  assert.match(html, /<div id="tab-usage" class="tab-panel"><iframe id="usage-frame"/);
  assert.match(html, /name === 'usage'[\s\S]{0,200}manual\/naviweb-usage\.html/);
  assert.match(html, /#tab-usage iframe,/);
});

test('문서는 mail 원본(manual/)에 있고 핵심 내용과 링크가 들어 있다', () => {
  assert.ok(doc.length > 5000);
  assert.match(doc, /<title>나비웹 사용법<\/title>/);
  assert.ok(!/초안 \d+판/.test(doc), '초안 표시는 뺀다');
  assert.match(doc, /href="https:\/\/naviweb\.kr\/navi-llm\.html"[^>]*target="_blank"/);
  assert.match(doc, /개인 전용 LLM <span class="soon">준비 중<\/span>/);
  assert.match(doc, /안드로이드 앱 준비 중/);
  for (const h of ['나만의 데이터 금고(PDV)', '나비 도우미', '일머리 SP (총감독)']) assert.ok(doc.includes(h), h);
});

test('메뉴 이름은 8개 언어 모두 번역돼 있다', () => {
  for (const l of ['en', 'ja', 'zh', 'es', 'fr', 'de', 'vi', 'id']) {
    const t = readFileSync(new URL(`../i18n/${l}.js`, import.meta.url), 'utf8');
    assert.match(t, /"간단한 소개": "[^"]+"/, l);
  }
});

test('레일(naviweb-rail.js)이 "간단한 소개"를 "일머리" 바로 위 주 메뉴에 둔다', () => {
  const rail = readFileSync(new URL('../naviweb-rail.js', import.meta.url), 'utf8');
  const a = rail.indexOf("byId('usage')"), b = rail.indexOf("byId('guidenav')");
  assert.ok(a > 0 && b > a, '간단한 소개를 일머리보다 먼저 main 에 붙인다');
  assert.match(rail, /setIcon\(us, 'book', '간단한 소개'\)/);
  assert.match(rail, /main\.appendChild\(us\)/);
});

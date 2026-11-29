import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const R = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const TITLE = '오픈해시 + 개인 전용 LLM = 나비';

test('첫 화면 제목: 글자·나비 착지 대상·? 두 개가 서로 맞는다', () => {
  const h = R('desktop.html'), m = /<div class="chat-landing-title">(.*?)<\/div>/.exec(h);
  assert.ok(m);
  assert.equal(m[1].replace(/<[^>]+>/g, ''), TITLE);
  assert.ok(m[1].includes('<span class="lt-navi">나비</span>'));
  assert.deepEqual([...m[1].matchAll(/class="lt-q" data-panel="(\w+)"/g)].map((x) => x[1]), ['openhash', 'llm']);
  assert.ok(h.includes("default:  { title: '" + TITLE + "',"));
  assert.ok(h.includes('_landingTitleSet(t, ui.title)'));
  const b = R('butterfly-landing.js');
  assert.ok(b.includes("'" + TITLE + "'") && b.includes("querySelector('.lt-navi')"));
});

test('소개 패널: 오픈해시 탭이 openhash.html 을 연다', () => {
  const h = R('desktop.html');
  assert.ok(h.includes('id="intro-tab-openhash"') && h.includes("openhash: 'openhash.html?embed=mail&v="));
  assert.ok(R('ops/naviweb-proxy/mail-paths.js').includes('"openhash.html"'));
  assert.ok(R('openhash.html').includes('OpenHash'));
});

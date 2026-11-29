/**
 * tests/page-helpers.test.mjs — 대화창은 지금 보는 페이지의 도우미를 부른다 (2026-11-29, 주피터 지시)
 * 실행: node --test tests/page-helpers.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const P = require('../page-helpers.js');
const R = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');

test('과제·메일·서류 화면은 각각 과제도우미·메일 도우미·서류 도우미를 부른다', () => {
  const at = (tab, extra) => { const r = P.screen(Object.assign({ tab }, extra)); return r && r.helper ? P.HELPERS[r.helper][0] : r; };
  assert.equal(at('tasks'), '과제도우미');
  assert.equal(at('mail'), '메일 도우미');
  assert.equal(at('contacts'), '메일 도우미');
  assert.equal(at('docs'), '서류 도우미');
  assert.equal(at('myforms'), '서류 도우미');
  assert.equal(at('othersite'), '서류 도우미');
});

test('안내 SP는 인라인 SP로 보내며, 8000자 한도 안이다', () => {
  for (const key of Object.keys(P.HELPERS)) {
    const m = P.message(key, 'x'.repeat(9000), 'a');
    assert.equal(m.type, 'hondi-embed-sp');
    assert.ok(m.sp.startsWith('inline:page:' + key));
    assert.ok(m.spText.length <= 8000, key + ' ' + m.spText.length);
    assert.equal(m.label, P.HELPERS[key][0]);
    assert.ok(m.greeting.startsWith(m.label) && m.greeting.length <= 300);
  }
});

test('화면에 연결: desktop.html 이 page-helpers.js 를 불러오고, 대화창은 페이지 도우미를 지원한다', () => {
  assert.match(R('desktop.html'), /<script src="page-helpers\.js\?v=/);
  assert.match(R('hondi-chat.js'), /setPage: setPage/);
  assert.ok(!R('pdv-panel.js').includes('저는 나만의 AI 비서 나비입니다') && R('pdv-panel.js').includes('데이터 금고 도우미'));
});

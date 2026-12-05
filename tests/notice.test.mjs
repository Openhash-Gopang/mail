import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let JSDOM = null;
try { ({ JSDOM } = require('jsdom')); } catch { try { ({ JSDOM } = createRequire('/home/claude/')('jsdom')); } catch { /* jsdom 이 없으면 화면 동작 시험은 건너뛴다 */ } }
const SRC = readFileSync(new URL('../notice.js', import.meta.url), 'utf8');
const tick = () => new Promise((r) => setTimeout(r, 5));
function make(stored) {
  const dom = new JSDOM('<body><div data-notice="a">안내 가</div><div id="host"></div><div class="err">오류</div><button data-notice-restore hidden>숨긴 안내 다시 보기</button></body>', { url: 'https://naviweb.kr/', runScripts: 'outside-only' });
  if (stored) dom.window.localStorage.setItem('navi_notices_hidden_v1', stored);
  dom.window.eval(SRC);
  return dom;
}
const $ = (d, s) => d.window.document.querySelector(s);

test('표시한 문구에만 버튼이 하나 붙는다', { skip: !JSDOM }, async () => {
  const d = make(); await tick();
  assert.equal($(d, '[data-notice="a"] > .nv-x').textContent, '다시 보지 않기 ×');
  assert.equal(d.window.document.querySelectorAll('.nv-x').length, 1);
  assert.equal($(d, '.err').children.length, 0);
});
test('나중에 그려지거나 글이 바뀌어도 버튼이 다시 붙는다', { skip: !JSDOM }, async () => {
  const d = make(); await tick();
  $(d, '#host').innerHTML = '<p data-notice="b">안내 나</p>'; await tick();
  assert.ok($(d, '[data-notice="b"] > .nv-x'));
  $(d, '[data-notice="b"]').textContent = '새 글'; await tick();
  assert.equal(d.window.document.querySelectorAll('[data-notice="b"] > .nv-x').length, 1);
});
test('누르면 그 안내만 숨고, 다시 그려도 숨고, 되돌릴 수 있다', { skip: !JSDOM }, async () => {
  const d = make(); await tick();
  $(d, '#host').innerHTML = '<p data-notice="b">안내 나</p>'; await tick();
  assert.equal($(d, '[data-notice-restore]').hidden, true);
  $(d, '[data-notice="b"] > .nv-x').click();
  assert.ok($(d, '[data-notice="b"]').classList.contains('nv-off'));
  assert.ok(!$(d, '[data-notice="a"]').classList.contains('nv-off'));
  $(d, '#host').innerHTML = '<p data-notice="b">안내 나</p>'; await tick();
  assert.ok($(d, '[data-notice="b"]').classList.contains('nv-off'));
  assert.equal($(d, '[data-notice-restore]').hidden, false);
  $(d, '[data-notice-restore]').click();
  assert.ok(!$(d, '[data-notice="b"]').classList.contains('nv-off'));
});
test('저장해 둔 숨김은 다음에 열어도 유지된다', { skip: !JSDOM }, async () => {
  const d = make('{"a":1}'); await tick();
  assert.ok($(d, '[data-notice="a"]').classList.contains('nv-off'));
});
test('데스크톱 화면: notice.js 를 싣고 안내 키가 겹치지 않는다', () => {
  const html = readFileSync(new URL('../desktop.html', import.meta.url), 'utf8');
  assert.match(html, /<script src="notice\.js\?v=/);
  const keys = [...html.replace(/<script[\s\S]*?<\/script>/g, '').matchAll(/data-notice="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(keys.length >= 40);
  assert.equal(new Set(keys).size, keys.length);
});

test('[data-help-scope] 안의 안내는 ? 아이콘이 되고, 누르면 팝업에 문구가 나온다(카드면 제목 옆)', { skip: !JSDOM }, async () => {
  const dom = new JSDOM('<body><div data-help-scope><div class="md-card"><h4>제목</h4><div data-notice="n1">설명 하나</div><div data-notice="n2">설명 둘</div></div><p data-notice="n3">따로 있는 설명</p></div><div data-notice="out">범위 밖</div></body>', { runScripts: 'outside-only' });
  dom.window.eval(SRC); await tick();
  const D = dom.window.document;
  assert.equal(D.querySelectorAll('h4 > .nv-q').length, 1);                 // 카드 안 두 문구는 한 아이콘으로
  assert.ok(D.querySelector('[data-help-scope] > .nv-q'));                  // 카드 밖은 그 자리에 아이콘
  assert.equal(D.querySelectorAll('[data-help-scope] .nv-x').length, 0);    // 다시 보지 않기 버튼은 없다
  assert.ok(D.querySelector('[data-notice="out"] > .nv-x'));                // 범위 밖은 기존 배너 그대로
  D.querySelector('h4 > .nv-q').click();
  const pop = D.querySelector('.nv-pop'); assert.ok(pop);
  assert.ok(pop.textContent.includes('설명 하나') && pop.textContent.includes('설명 둘'));
  pop.querySelector('.nv-pop-act button').click();
  assert.equal(D.querySelector('.nv-pop'), null);
});

test('프로필 위쪽 안내 둘은 제목(h3) 옆 아이콘 하나로 합쳐지고, 열려 있는 동안 on 표시', { skip: !JSDOM }, async () => {
  const dom = new JSDOM('<body><div data-help-scope><section class="set-sec"><div class="m3-head"><h3>프로필</h3></div><div data-notice="profile-head">첫 안내</div><div data-notice="profile-keys">둘째 안내</div></section></div></body>', { runScripts: 'outside-only' });
  dom.window.eval(SRC); await tick();
  const D = dom.window.document, q = D.querySelectorAll('h3 > .nv-q');
  assert.equal(q.length, 1);
  q[0].click(); assert.ok(q[0].classList.contains('on'));
  assert.ok(D.querySelector('.nv-pop').textContent.includes('첫 안내') && D.querySelector('.nv-pop').textContent.includes('둘째 안내'));
  D.querySelector('.nv-pop-act button').click(); assert.ok(!q[0].classList.contains('on'));
});

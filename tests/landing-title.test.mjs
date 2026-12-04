import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let JSDOM = null;
try { ({ JSDOM } = require('jsdom')); } catch { /* jsdom 이 없으면 화면 동작 시험은 건너뛴다 */ }
const R = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const TITLE = '프라이빗 데이터 금고 + 전용 LLM = 나만의 AI 비서(나비)';

test('첫 화면 제목: 글자·나비 착지 대상·? 두 개가 서로 맞는다', () => {
  const h = R('desktop.html'), m = /<div class="chat-landing-title">(.*?)<\/div>/.exec(h);
  assert.ok(m);
  assert.equal(m[1].replace(/<[^>]+>/g, ''), TITLE);
  assert.ok(m[1].includes('<span class="lt-navi">나비</span>'));
  assert.ok(m[1].includes('= <b class="lt-b">나</b>만의 AI <b class="lt-b">비</b>서(<span class="lt-navi">나비</span>)'), "'나'·'비'만 굵게");
  assert.equal((m[1].match(/<b class="lt-b">/g) || []).length, 2);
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

test('?: 열어본 것만 숨기고, 제목을 다시 그려도 유지되며, 복원 버튼으로 돌아온다', { skip: !JSDOM }, async () => {
  const title = /<div class="chat-landing-title">.*?<\/div>/.exec(R('desktop.html'))[0];
  const dom = new JSDOM('<body>' + title + '<button data-notice-restore hidden>숨긴 안내 다시 보기</button></body>', { url: 'https://naviweb.kr/', runScripts: 'outside-only' });
  const w = dom.window, $ = (s) => w.document.querySelector(s), tick = () => new Promise((r) => setTimeout(r, 5));
  w.eval(R('notice.js')); await tick();
  const off = (k) => $('.lt-q[data-panel="' + k + '"]').classList.contains('nv-off');
  assert.ok(!off('openhash') && !off('llm'));
  assert.equal(w.document.querySelectorAll('.nv-x').length, 0);
  const t = $('.chat-landing-title'), original = t.innerHTML;
  w.NaviNotice.hide('title-help-openhash');
  assert.ok(off('openhash') && !off('llm'));
  assert.equal($('[data-notice-restore]').hidden, false);
  t.textContent = '다른 제목'; await tick(); t.innerHTML = original; await tick();
  assert.ok(off('openhash') && !off('llm'));
  assert.ok(JSON.parse(w.localStorage.getItem('navi_notices_hidden_v1'))['title-help-openhash']);
  $('[data-notice-restore]').click();
  assert.ok(!off('openhash') && !off('llm'));
});

test('?: 누르면 숨김을 호출하고, 좁은 화면에서도 소개 버튼을 숨기지 않는다', () => {
  const h = R('desktop.html');
  assert.ok(h.includes("NaviNotice.hide(q.getAttribute('data-hint'))"));
  assert.ok(h.includes('.chat-landing-title .lt-q.nv-off{display:none}'));
  assert.ok(!h.includes('.side-intro{display:none}') && h.includes('.side-nav:not(.sn-open) .side-intro{opacity:1;pointer-events:auto}}'));
});

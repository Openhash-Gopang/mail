// app-banner.js — 앱 설치 배너(2026-12-06): 설치 판정·표시 규칙·닫기
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let JSDOM = null; try { ({ JSDOM } = await import('jsdom')); } catch (e) { /* 없으면 DOM 시험 생략 */ }
const skip = !JSDOM && 'jsdom 없음';
const { _pure: P } = require('../app-banner.js');
const WIN = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130', AND = 'Mozilla/5.0 (Linux; Android 14; Pixel) Mobile Chrome/130', APP = WIN + ' NaviwebDesktop/0.1.0', MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X) Safari';

test('installed: 데스크톱 앱 안·계정 기기·캐시 중 하나면 설치됨', () => {
  assert.deepEqual(P.installed({ ua: WIN }), { desktop: false, android: false });
  assert.equal(P.installed({ ua: APP }).desktop, true);
  assert.deepEqual(P.installed({ ua: WIN, devices: [{ app: 'android' }, { app: '' }] }), { desktop: false, android: true });
  assert.equal(P.installed({ ua: WIN, devices: [{ app: 'desktop' }] }).desktop, true);
  assert.deepEqual(P.installed({ ua: WIN, flags: { desktop: true, android: true } }), { desktop: true, android: true });
  assert.deepEqual(P.installed({}), { desktop: false, android: false });
});
test('plan: 둘 다 설치하면 배너 없음, 데스크톱 단추는 Windows 에서만', () => {
  assert.deepEqual(P.plan({ desktop: false, android: false }, WIN), { desktop: true, android: true });
  assert.deepEqual(P.plan({ desktop: true, android: false }, WIN), { desktop: false, android: true });
  assert.deepEqual(P.plan({ desktop: true, android: true }, WIN), { desktop: false, android: false });
  assert.deepEqual(P.plan({ desktop: false, android: false }, AND), { desktop: false, android: true });
  assert.deepEqual(P.plan({ desktop: false, android: false }, MAC), { desktop: false, android: true });
});
function load(ua, pre) {
  const dom = new JSDOM('<!doctype html><body><button id="hd-pull"></button><main>본문</main></body>', { url: 'https://naviweb.kr/desktop', runScripts: 'outside-only'});
  const w = dom.window; Object.defineProperty(w.navigator, 'userAgent', { value: ua, configurable: true }); if (pre) pre(w);
  w.eval(require('node:fs').readFileSync(new URL('../app-banner.js', import.meta.url), 'utf8'));
  return w;
}
test('배너: 처음엔 보이고 닫으면 가려지며, 다시 열면(새 화면) 또 보인다', { skip }, () => {
  let w = load(WIN); w.NaviAppBanner.render();
  let b = w.document.getElementById('app-banner'); assert.ok(b && !b.hidden);
  assert.equal(b.previousElementSibling.id, 'hd-pull');
  assert.equal(b.querySelectorAll('.ab-btn').length, 2);
  b.querySelector('.ab-x').click(); assert.equal(b.hidden, true);
  w.NaviAppBanner.render(); assert.equal(w.document.getElementById('app-banner').hidden, true);   // 같은 화면에서는 계속 닫힘
  w = load(WIN); w.NaviAppBanner.render(); assert.equal(w.document.getElementById('app-banner').hidden, false);   // 새로 열면 다시
});
test('배너: 데스크톱 앱 안에서는 데스크톱 단추 없음, 설치 흔적이 모두 있으면 배너가 사라진다', { skip }, () => {
  let w = load(APP); w.NaviAppBanner.render();
  const t = [...w.document.querySelectorAll('#app-banner .ab-btn')].map(a => a.textContent); assert.deepEqual(t, ['안드로이드 앱 설치']);
  w = load(APP, x => x.localStorage.setItem('navi_app_android', '1')); w.NaviAppBanner.render();
  assert.equal(w.document.getElementById('app-banner'), null);
});

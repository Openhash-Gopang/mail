import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
const R = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const LANGS = ['en', 'ja', 'zh', 'es', 'fr', 'de', 'vi', 'id'];
const dict = (l) => { const w = { NAVI_I18N: {} }; new Function('window', R(`i18n/${l}.js`))(w); return w.NAVI_I18N[l]; };

test('다국어: 상단 바 오른쪽에 언어·국가 선택 자리가 있고 언어 모듈을 머리에서 동기로 불러온다', () => {
  const h = R('desktop.html');
  assert.ok(h.includes('<div class="lp-host" id="lp-host"></div>'));
  assert.ok(!h.includes('id="pricing-btn"'), '우측 상단 플랜 업그레이드 단추는 없앴다(왼쪽 메뉴에만 있다)');
  assert.match(h, /<script src="assets\/i18n\.js(\?v=\w+)?"><\/script>/);
  assert.ok(h.indexOf('assets/i18n.js') < h.indexOf('</head>'));
  assert.match(h, /mountPicker\(host\)/);
  assert.match(h, /document\.addEventListener\('navi:locale'/);
});

test('다국어: 구글 방식 — 버튼은 지구본 아이콘만(이름은 aria-label), 국기는 목록 줄에서만 보인다', () => {
  const j = R('assets/i18n.js');
  assert.match(j, /fl\.innerHTML = GLOBE/);
  assert.match(j, /btn\.setAttribute\('aria-label', t\('언어·국가 선택'\) \+ ': ' \+ regionName\(state\.country, 'en'\)/);
  assert.match(j, /return \{ lang: 'en', country: 'US' \}/);   // 브라우저 언어를 모를 때만 영어
  assert.ok(j.includes('#cd2e3a') && j.includes('#0047a0'));
  const row = /id="' \+ id \+ '-o'[\s\S]*?<\/li>';/.exec(j)[0];
  assert.ok(/flagHtml/.test(row), '목록 줄에 국기가 있음');
  assert.ok(!/fromCodePoint/.test(j), '국기 이모지는 쓰지 않음(윈도우에서 글자로 보임)');
});

test('다국어: 서류 화면(iframe)에 언어·국가를 넘기고, 요청에는 출처를 확인해 답한다', () => {
  const h = R('desktop.html');
  assert.ok(h.includes("frame.src = u + '?embed=mail' + _i18nQuery()"));
  assert.ok(h.includes("type: 'navi-locale'") && h.includes("d.type !== 'navi-locale-request'"));
  assert.match(h, /naviweb\\\.kr\|hondi\\\.net/);
});

test('다국어: 사전 8개 언어가 모두 있고 서로 같은 문구를 가진다(번역 빠짐 없음)', () => {
  const en = dict('en');
  assert.ok(Object.keys(en).length >= 30);
  for (const l of LANGS) {
    assert.ok(existsSync(new URL(`../i18n/${l}.js`, import.meta.url)), l);
    const d = dict(l);
    assert.deepEqual(Object.keys(d).sort(), Object.keys(en).sort(), l);
    for (const [k, v] of Object.entries(d)) assert.ok(typeof v === 'string' && v.length, `${l}: ${k}`);
  }
});

test('다국어: 화면에 쓰는 왼쪽 메뉴·상단 바 문구가 영어 사전에 있다', () => {
  const en = dict('en'), h = R('desktop.html');
  const nav = h.slice(h.indexOf('<nav class="side-nav"'), h.indexOf('</nav>'));
  const need = new Set();
  for (const m of nav.matchAll(/>\s*([^<>]*[가-힣][^<>]*?)\s*(?:<|$)/g)) {
    const t = m[1].trim();
    if (t && !t.includes('${')) need.add(t);
  }
  const skip = new Set(['하위 메뉴 펼치기/접기']);
  const missing = [...need].filter((k) => !(k in en) && !skip.has(k));
  assert.deepEqual(missing, [], '영어 사전에 없는 왼쪽 메뉴 문구: ' + JSON.stringify(missing));
  for (const k of ['나비웹', '나비웹 ↗', '기능 개선 제안', '요금제', '나만의 AI 비서, 나비']) assert.ok(k in en, k);
});

test('다국어: 언어를 바꿔도 메뉴·상단 바 판단은 한국어 원문으로 한다(_topbarOwnText)', () => {
  const h = R('desktop.html');
  assert.ok(h.includes('.map(n => _i18nOrig(n)).join'));
  assert.ok(h.includes("const _ikey = label + '\\u0001' + _i18nLang();"));
});

test('다국어: 드롭다운에는 언어 버튼 줄이 없다(국가만 고르면 그 나라의 기본 언어)', () => {
  assert.ok(!/lp-langs|lp-chip/.test(R('assets/i18n.js') + R('desktop.html')));
});

test('다국어: 국기는 시안 B(원형, 지름 24px)', () => {
  assert.ok(R('desktop.html').includes('.lp-flag{display:block;width:24px;height:24px;border-radius:50%}'));
  assert.ok(R('assets/i18n.js').includes('viewBox="5 0 20 20" width="24" height="24"'));
});

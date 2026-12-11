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

test('사용법 화면은 iframe 없이 일반 HTML 로 문서를 처음 열 때 한 번 그린다', () => {
  assert.match(html, /<div id="tab-usage" class="tab-panel"><div id="usage-root"><\/div><\/div>/);
  assert.ok(!html.includes('id="usage-frame"'));
  assert.match(html, /_usageShow\(\)/);
  assert.match(html, /NaviUsage\.mount\(host, 'manual\/naviweb-usage\.html/);
  assert.match(html, /usage-page\.js\?v=/);
  assert.ok(!/#tab-usage iframe/.test(html));
  assert.match(html, /main\.content:has\(> #tab-usage\.active\)\{padding-top:0\}/);   // 위쪽 빈 공간을 줄인다
});

test('사용법 문서에는 iframe 이 하나도 없고, 애니메이션은 usage-page.js 가 자리(an-slot)에 올린다', () => {
  assert.ok(!doc.includes('<iframe'));
  assert.equal((doc.match(/class="an-slot"/g) || []).length, 5);
  assert.match(doc, /<script src="\.\.\/usage-page\.js/);
  const js = readFileSync(new URL('../usage-page.js', import.meta.url), 'utf8');
  assert.ok(!/createElement\(['"]iframe/.test(js));
  assert.match(js, /NaviUsage = \{ mount/);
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

test('레일(naviweb-rail.js)이 "간단한 소개"를 "도움말과 소개"의 첫 서브 메뉴로 둔다', () => {
  const rail = readFileSync(new URL('../naviweb-rail.js', import.meta.url), 'utf8');
  assert.match(rail, /setIcon\(us, 'intro', '간단한 소개'\)/);
  assert.match(rail, /hl\.insertBefore\(us, hl\.firstChild\)/);
  assert.doesNotMatch(rail, /main\.appendChild\(us\)/);
});

test('사용법 문서 맨 위에 PC·폰·태블릿 탭이 있고 기기별 안내가 따로 있다', () => {
  assert.match(doc, /id="guide-tabs"/);
  for (const k of ['pc', 'phone', 'tablet']) {
    assert.match(doc, new RegExp(`role="tab" id="t-${k}" data-tab="${k}"`), k);
    assert.match(doc, new RegExp(`id="p-${k}" role="tabpanel"`), k);
  }
  assert.ok(doc.indexOf('id="guide-tabs"') < doc.indexOf('id="p-pc"'));
  assert.ok(doc.indexOf('id="p-tablet"') < doc.indexOf('id="detail"'), '기존 일머리 설명은 기기별 안내 뒤에 둔다');
});

test('기기별 안내는 가입·로그인·전문가 페르소나·인프라 AI·AI 정부를 모두 다룬다', () => {
  for (const w of ['가입', '숫자', '전문가 페르소나', '인프라 AI', 'AI 정부', '나비웹 도우미', '백업 키', '나비 숫자 코드'])
    assert.ok(doc.includes(w), w);
  assert.match(doc, /naviweb\.kr\/desktop/);
});

test('사용법의 그림 파일이 모두 실제로 있다', () => {
  const imgs = [...doc.matchAll(/src="(manual-img\/[^"]+)"/g)].map((m) => m[1]);
  assert.ok(imgs.length >= 12, '화면 그림 12장 이상');
  for (const f of imgs) assert.ok(existsSync(new URL('../manual/' + f, import.meta.url)), f);
});

test('사용법 맨 위에 "사람이 사이트를 돌아다니던 웹" 애니메이션이 들어 있다', () => {
  assert.ok(doc.indexOf('id="old-web-slot"') > 0 && doc.indexOf('id="old-web-slot"') < doc.indexOf('id="guide-tabs"'));
  assert.match(doc, /사람이 사이트를 일일이 돌아다니던 재래식 웹/);
  assert.match(doc, /data-an="old-web-animation\.html/);
  assert.ok(existsSync(new URL('../manual/old-web-animation.html', import.meta.url)));
  const an = readFileSync(new URL('../manual/old-web-animation.html', import.meta.url), 'utf8');
  assert.match(an, /prefers-reduced-motion/);
  assert.match(an, /naviAnimH/);
});

test('사용법 맨 위 다섯 탭(기존 웹·나비 + 기존 웹·나비웹·기존 AI·나비 + 전용 AI)과 애니메이션 배정', () => {
  for (const n of ['기존 웹', '나비 + 기존 웹', '나비웹', '기존 AI', '나비 + 전용 AI']) assert.ok(doc.includes('>' + n + '</button>'), n);
  assert.equal((doc.match(/data-ctab="/g) || []).length, 5);
  const t = doc.indexOf('id="concept-tabs"'), p1 = doc.indexOf('id="cp-old"'), p2 = doc.indexOf('id="cp-navi-old"');
  assert.ok(t > 0 && t < p1 && p1 < doc.indexOf('id="old-web-slot"') && doc.indexOf('id="old-web-slot"') < p2);
  assert.ok(p2 < doc.indexOf('id="navi-old-web-slot"') && doc.indexOf('id="navi-old-web-slot"') < doc.indexOf('id="cp-navi"'));
  assert.ok(doc.indexOf('id="cp-navi-ai"') < doc.indexOf('id="guide-tabs"'));
});

test('사용법 맨 위에 "나비 + 재래식 웹" 애니메이션이 재래식 웹 애니메이션 바로 아래에 있다', () => {
  const a = doc.indexOf('id="old-web-slot"'), b = doc.indexOf('id="navi-old-web-slot"'), c = doc.indexOf('id="guide-tabs"');
  assert.ok(a > 0 && a < b && b < c);
  assert.match(doc, /<b>나비 \+ 기존 웹<\/b>/);
  const an = readFileSync(new URL('../manual/navi-old-web-animation.html', import.meta.url), 'utf8');
  assert.match(an, /<title>나비 \+ 재래식 웹<\/title>/);
  assert.match(an, /prefers-reduced-motion/);
  assert.match(an, /data:image\/png;base64,/);   // 공식 로고
  assert.match(an, /승인은 사용자|사용자 승인/);   // 로그인·최종 확인은 사용자가
});

test('나비웹 탭에 나비끼리 소통하는 애니메이션이 있다', () => {
  assert.ok(doc.indexOf('id="cp-navi"') < doc.indexOf('id="navi-web-slot"') && doc.indexOf('id="navi-web-slot"') < doc.indexOf('id="cp-ai"'));
  const an = readFileSync(new URL('../manual/navi-web-animation.html', import.meta.url), 'utf8');
  assert.match(an, /기관/); assert.match(an, /naviAnimH/); assert.match(an, /prefers-reduced-motion/);
  assert.match(an, /data:image\/png;base64,/); assert.match(an, /승인과 최종 확인은 사용자/);
});

test('기존 AI 탭에 데이터가 AI로 건너가는 애니메이션이 있다', () => {
  assert.ok(doc.indexOf('id="cp-ai"') < doc.indexOf('id="old-ai-slot"') && doc.indexOf('id="old-ai-slot"') < doc.indexOf('id="cp-navi-ai"'));
  const an = readFileSync(new URL('../manual/old-ai-animation.html', import.meta.url), 'utf8');
  assert.ok(an.startsWith('<!DOCTYPE html>'));
  for (const n of ['Claude', 'ChatGPT', 'Gemini', 'Grok', '카카오', '네이버']) assert.ok(an.includes(n), n);
  assert.match(an, /naviAnimH/); assert.match(an, /prefers-reduced-motion/); assert.match(an, /서비스와 설정마다 다릅니다/);
});

test('나비 + 전용 AI 탭에 데이터 금고와 내 전용 AI 애니메이션이 있다', () => {
  assert.ok(doc.indexOf('id="cp-navi-ai"') < doc.indexOf('id="navi-ai-slot"') && doc.indexOf('id="navi-ai-slot"') < doc.indexOf('id="guide-tabs"'));
  assert.ok(!doc.includes('이 탭의 애니메이션은 곧 추가됩니다'));
  const an = readFileSync(new URL('../manual/navi-ai-animation.html', import.meta.url), 'utf8');
  assert.ok(an.startsWith('<!DOCTYPE html>'));
  for (const n of ['나만의 데이터 금고', 'PDV', '내 전용 AI', '개인정보 가림막', '●●●', '입법 AI', '사법 AI', '행정 AI', '금융 AI', '교육 AI', '의료 AI', '시장 AI', '교통 AI']) assert.ok(an.includes(n), n);
  assert.ok(!an.includes('웹 검색 엔진'));
  assert.match(an, /naviAnimH/); assert.match(an, /prefers-reduced-motion/); assert.match(an, /data:image\/png;base64,/);
});

test('레일: 국가 인프라는 서브 메뉴 없는 단일 메뉴(개발 현황 바로 위)이고, 도움말과 소개만 묶음으로 남는다', () => {
  const rail = readFileSync(new URL('../naviweb-rail.js', import.meta.url), 'utf8');
  assert.match(rail, /mk\('infranation', '국가 인프라'/);
  assert.ok(rail.indexOf("main.appendChild(nib)") > 0, '국가 인프라는 주 메뉴의 맨 아래');
  assert.match(rail, /hl\.insertBefore\(dv, spBtn\.nextSibling\)/);   // 개발 현황은 도움말과 소개의 서브 메뉴
  assert.doesNotMatch(rail, /nw-grp-ex/);
  assert.match(rail, /nw-infra-hold/);   // 금융·안전·공공 항목 단추는 숨긴 자리에 보관
  for (const t of ['금융과 경제', '안전과 생활', '공공과 시민', '도움말과 소개']) assert.ok(rail.includes(t), t);
  assert.match(rail, /window\._nationInfraOpen = function/);
  assert.match(rail, /id = 'tab-infranation'/);
  const css = readFileSync(new URL('../naviweb-theme.css', import.meta.url), 'utf8');
  assert.match(css, /\.nw-grp\.open>\.nw-grp-list\{display:block\}/);
  assert.match(css, /\.nw-in-b\{/);
  const pt = readFileSync(new URL('../naviweb-pagetitle.js', import.meta.url), 'utf8');
  assert.match(pt, /NW_INFRA_IDS/);   // 항목 화면의 제목 왼쪽 뒤로 가기 화살표
});

test("좌측 메뉴 '간단한 소개' 아이콘은 원 안의 i 아이콘(intro)이다", () => {
  const r = readFileSync(new URL('../naviweb-rail.js', import.meta.url), 'utf8');
  assert.match(r, /setIcon\(us, 'intro', '간단한 소개'\)/);
  assert.match(r, /P\.intro = '<circle/);
});

test("좌측 메뉴 '나비 숫자 코드': 간단한 소개 아래, 카메라 앵글 속 노란 나비, 숫자 코드 대화를 연다", () => {
  const r = readFileSync(new URL('../naviweb-rail.js', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../naviweb-theme.css', import.meta.url), 'utf8');
  assert.ok(r.indexOf("main.appendChild(us)") < r.indexOf("nc.id = 'tab-btn-nabicode'") || r.indexOf("main.appendChild(us)") < r.indexOf("nc.setAttribute('onclick'"));
  assert.match(r, /_switchTab\('nabicode'\)/);
  assert.match(r, /icons\/navi-logo-mark\.png/);
  assert.ok(existsSync(new URL('../icons/navi-logo-mark.png', import.meta.url)));
  assert.match(css, /\.nw-vf\{[^}]*#F9B91C/);
  assert.match(css, /\.nw-i\.nw-s\{fill:none/);
});

test('나비 숫자 코드 메뉴: 전용 화면(iframe) + 안내 문서(애니메이션 5탭·초보자 설명 3개)', async () => {
  const fs = await import('node:fs');
  const h = readFileSync(new URL('../desktop.html', import.meta.url), 'utf8');
  assert.ok(h.includes('id="tab-nabicode"') && h.includes('id="nabicode-frame"'));
  assert.ok(h.includes("name === 'nabicode'") && h.includes('manual/naviweb-numcode.html'));
  const d = readFileSync(new URL('../manual/naviweb-numcode.html', import.meta.url), 'utf8');
  for (const t of ['취지', '나비웹 - 기관', '나비웹 - 개인', '나비 기능 개선', '집단 지성']) assert.ok(d.includes('>' + t + '</button>'), t);
  for (const t of ['폰으로 나비 숫자 코드 읽기', '프로필 작성하기', '나만의 AI 비서 갱신하기']) assert.ok(d.includes(t), t);
  assert.ok(d.includes("id:'numcode'"), '높이 알림');
});

test('프로필: 내 AI 비서 추가 지침은 항상 비공개이고 페이지·프로필 대화에 나가지 않는다', async () => {
  const fs = await import('node:fs');
  const h = readFileSync(new URL('../desktop.html', import.meta.url), 'utf8');
  assert.ok(h.includes('id="pf-acbox"') && h.includes('id="pf-ac-rows"'));
  assert.ok(h.includes("grp: 'ac'"));
  assert.ok(h.includes("t.pub = t.grp === 'ac' ? false : !!x.pub"), '되살릴 때 공개로 바뀌지 않는다');
  assert.ok(h.includes("f.grp !== 'ac' && String(f.value).trim()"), '프로필 대화로 보내지 않는다');
});

test('좌측 메뉴: 일머리 바로 아래 나만의 AI — SP Author 와 나비의 관계 설명 화면', async () => {
  const fs = await import('node:fs');
  const r = readFileSync(new URL('../naviweb-rail.js', import.meta.url), 'utf8');
  const i = r.indexOf("setIcon(g, 'dash', '일머리')"), j = r.indexOf("mk('mypar', '나만의 AI'"), k = r.indexOf("var dv = byId('devlog')");
  assert.ok(i > 0 && j > i && k > j, '일머리 → 나만의 AI → 개발 현황 순서');
  assert.match(r, /_switchTab\('myai'\)/);
  const h = readFileSync(new URL('../desktop.html', import.meta.url), 'utf8');
  assert.ok(h.includes('id="tab-myai"') && h.includes("name === 'myai'") && h.includes('manual/naviweb-myai.html'));
  const d = readFileSync(new URL('../manual/naviweb-myai.html', import.meta.url), 'utf8');
  for (const t of ['SP Author', 'Profile SP', '공통 SP', '내 보완 사항', '도청 공통 SP', '변호사 공통 SP', '의사 공통 SP', '지금은 이런 상태입니다']) assert.ok(d.includes(t), t);
  assert.ok(d.includes("id:'myai'"), '높이 알림');
});

test('나만의 AI: SP 계층도(AC 위치)·제주 SP 목록·예시 SP 페이지', async () => {
  const fs = await import('node:fs');
  const d = readFileSync(new URL('../manual/naviweb-myai.html', import.meta.url), 'utf8');
  for (const t of ['나의 나비(AC)는 여기에 있습니다', 'naviweb-sp-example.html?id=doctor-hong', 'naviweb-sp-example.html?id=lawyer-lim', 'id="jeju-dir"', '노란 나비 + 10칸 숫자', 'naviCodeCall', '제주 소재 대학교, 초·중·고등학교, 각종 단체의 SP가 없습니다']) assert.ok(d.includes(t), t);
  const j = JSON.parse(readFileSync(new URL('../manual/jeju-sp-directory.json', import.meta.url), 'utf8'));
  assert.ok(j.meta.total > 300 && j.meta.withPhone > 0);
  for (const c of j.cats) for (const e of c.items.concat(c.sub ? c.sub.items : [])) {
    assert.ok(e.n, '이름');
    if (e.c) assert.match(e.c, /^064\d{7}$/, '나비 번호는 064로 시작하는 10자리');
    if (e.c) assert.ok(e.ts, '번호에는 출처 표시');
  }
  const x = readFileSync(new URL('../manual/naviweb-sp-example.html', import.meta.url), 'utf8');
  assert.ok(x.includes('doctor-hong') && x.includes('lawyer-lim') && x.includes('가상 인물'));
});

test('좌측 메뉴: K-Law 바로 아래 AI 정부 — 제주도·중앙 두 탭', async () => {
  const fs = await import('node:fs');
  const rail = readFileSync(new URL('../naviweb-rail.js', import.meta.url), 'utf8');
  const i = rail.indexOf("mk('klawcourt'"), j = rail.indexOf("mk('aigov'"), k = rail.indexOf("var dv = byId('devlog')");
  assert.ok(i > 0 && j > i && k > j, 'klawcourt → aigov → 개발 현황 순서');
  assert.match(rail, /id = 'tab-aigov'/);
  assert.match(rail, /naviweb-aigov\.html\?emb=1&part=/);
  assert.ok(!rail.includes('SP란?') && rail.includes('AI 정부 - 지방') && rail.includes('AI 정부 - 중앙'));   // SP란은 나만의 AI 메뉴에 있다
  const d = readFileSync(new URL('../manual/naviweb-aigov.html', import.meta.url), 'utf8');
  assert.ok(d.includes("part:'aigov'") && d.includes('jeju-sp-directory.json') && d.includes('central-sp-directory.json'));
  const cj = JSON.parse(readFileSync(new URL('../manual/central-sp-directory.json', import.meta.url), 'utf8'));
  assert.ok(cj.items.length > 100 && cj.items.every(e => e.n && e.g && /^0990\d{6}$/.test(e.c)) && new Set(cj.items.map(e => e.c)).size === cj.items.length && cj.items.length > 400);
  const h = readFileSync(new URL('../desktop.html', import.meta.url), 'utf8');
  assert.ok(h.includes("'aigov-frame'"));
});

test('페이지 제목은 맨 위 줄(user-row) 왼쪽, AI 정부 탭은 그 오른쪽', async () => {
  const fs = await import('node:fs');
  const rail = readFileSync(new URL('../naviweb-rail.js', import.meta.url), 'utf8');
  const pt = readFileSync(new URL('../naviweb-pagetitle.js', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../naviweb-theme.css', import.meta.url), 'utf8');
  assert.ok(pt.includes('row.insertBefore(bar, row.firstChild)'));
  assert.ok(css.includes('.user-row #nw-pt{position:static'));
  assert.ok(readFileSync(new URL('../naviweb-tabdock.js', import.meta.url), 'utf8').includes("getElementById('user-row')"));
});

test('탭 줄 도킹: 처음엔 제목 아래, 스크롤하면 맨 위 줄 제목 오른쪽으로', () => {
  const dock = readFileSync(new URL('../naviweb-tabdock.js', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../naviweb-theme.css', import.meta.url), 'utf8');
  const rail = readFileSync(new URL('../naviweb-rail.js', import.meta.url), 'utf8');
  assert.match(html, /naviweb-tabdock\.js/);
  for (const sel of ['#tab-aigov', '#tab-whitepaper', '#tab-xokorea', '#tab-expert100k', '#tab-intro', '#tab-settings']) assert.ok(dock.includes(sel), sel);
  assert.match(dock, /bar\.animate\(/);
  assert.match(dock, /getElementById\('user-row'\)/);
  assert.match(css, /\.nw-tabs-docked/);
  assert.match(css, /button\.active\{background:#d3e3fd/);
  assert.match(rail, /pn\.appendChild\(tb\)/);
  assert.doesNotMatch(rail, /urow\.insertBefore\(tb/);
});

test('AI 정부: 제목 없이 탭 두 개만 맨 위 줄에 고정, 도킹 줄 되돌림 방지', () => {
  const dock = readFileSync(new URL('../naviweb-tabdock.js', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../naviweb-theme.css', import.meta.url), 'utf8');
  assert.match(dock, /PINNED = '#tab-aigov'/);
  assert.match(dock, /docked\._nwPh/);
  assert.match(css, /body\.nw-pinned \.user-row #nw-pt\{display:none!important\}/);
});

test('AI 정부 - 지방: 광역자치단체 16곳(광주+전남은 전남광주통합특별시)을 가나다순 드롭다운으로 보이고 제주를 모형으로 둔다', () => {
  const d = readFileSync(new URL('../manual/naviweb-aigov.html', import.meta.url), 'utf8');
  assert.ok(d.includes('id="rg"') && d.includes("localeCompare(b,'ko')") && d.includes('part=') === false || d.includes('(local|jeju|central)'));
  const list = d.match(/var REG=\[([^\]]+)\]/)[1].match(/'([^']+)'/g).map((x) => x.slice(1, -1));
  assert.equal(list.length, 16);
  assert.ok(list.includes('전남광주통합특별시') && !list.includes('광주광역시') && !list.includes('전라남도'));
  assert.deepEqual([...list].sort((a, b) => a.localeCompare(b, 'ko')).slice(0, 3), ['강원특별자치도', '경기도', '경상남도']);
});

test('AI 정부 - 지방: 검색형 드롭다운(초성·글자 실시간 검색)과 부산 목록', () => {
  const d = readFileSync(new URL('../manual/naviweb-aigov.html', import.meta.url), 'utf8');
  assert.ok(d.includes('role="combobox"') && d.includes('function rgFind') && d.includes("busan-sp-directory.json"));
  const b = JSON.parse(readFileSync(new URL('../manual/busan-sp-directory.json', import.meta.url), 'utf8'));
  const all = b.cats.flatMap((c) => [...c.items, ...(c.sub ? c.sub.items : [])]);
  assert.equal(all.length, b.meta.total);
  assert.equal(new Set(all.map((e) => e.c)).size, all.length, '코드는 서로 달라야 한다');
  const gu = b.cats.find((c) => c.id === 'city').items;
  assert.equal(gu.length, 16);
  for (const e of all) {
    if (e.tmp) assert.match(e.c, /^0993\d{6}$/);
    else assert.equal(e.c, e.t.replace(/\D/g, ''), '확인된 번호만 코드가 된다');
  }
  assert.ok(all.filter((e) => !e.tmp).every((e) => e.ts === 'official'));
});

test('AI 정부 - 지방: 16개 광역 모두 목록 파일이 있고, 코드가 겹치지 않으며, 호출에는 기본 SP 초안과 기관 정보가 따라간다', () => {
  const d = readFileSync(new URL('../manual/naviweb-aigov.html', import.meta.url), 'utf8');
  const list = d.match(/var REG=\[([^\]]+)\]/)[1].match(/'([^']+)'/g).map((x) => x.slice(1, -1));
  const dirs = d.match(/var DIRS=\{([^}]+)\}/)[1];
  const seen = new Map();
  for (const r of list) {
    const m = dirs.match(new RegExp("'" + r + "':'([^'?]+)"));
    assert.ok(m, r + ' 목록 연결');
    const j = JSON.parse(readFileSync(new URL('../manual/' + m[1], import.meta.url), 'utf8'));
    const all = j.cats.flatMap((c) => [...c.items, ...(c.sub ? c.sub.items : [])]);
    assert.ok(all.length >= 1 && all.length === j.meta.total, r);
    for (const e of all) {
      if (r !== '제주특별자치도') assert.ok(!seen.has(e.c), '코드 중복 ' + e.c + ' ' + e.n + ' / ' + seen.get(e.c));
      seen.set(e.c, e.n);
      if (e.tmp) assert.match(e.c, /^0\d{9}$/); else assert.equal(e.c, e.t.replace(/\D/g, ''));
    }
  }
  assert.ok(d.includes('SP-LOCAL-AGENCY-DRAFT_v1.0.md') && d.includes('ctx:ctxOf(e)'));
  const dt = readFileSync(new URL('../desktop.html', import.meta.url), 'utf8');
  assert.ok(dt.includes("context: String(d.ctx || '').slice(0, 700)"));
});

test('AI 정부: 모든 SP 항목에 버전·최종 수정일이 있고, 검색과 최근 수정순에 연결되어 있다', () => {
  const d = readFileSync(new URL('../manual/naviweb-aigov.html', import.meta.url), 'utf8');
  assert.ok(d.includes('function spv(e)') && d.includes('data-sort') && d.includes("m.d.replace(/-/g,'')") && d.includes('v:e.v,d:e.d'));
  for (const f of ['central', 'jeju', 'busan', 'seoul']) {
    const j = JSON.parse(readFileSync(new URL(`../manual/${f}-sp-directory.json`, import.meta.url), 'utf8'));
    const all = j.items || j.cats.flatMap((c) => [...c.items, ...(c.sub ? c.sub.items : [])]);
    for (const e of all.filter((x) => x.sp)) {
      assert.match(e.d, /^\d{4}-\d{2}-\d{2}$/, f + ' ' + e.n);
      if (/_v\d/.test(e.sp)) assert.match(e.v, /^v\d+(\.\d+)*$/);
    }
    if (f !== 'central') assert.match(j.meta.draft.d, /^\d{4}-\d{2}-\d{2}$/);
  }
});

test('AI 정부 - 지방: 서울은 실·국·과와 본부·사업소까지 올라 있다(공식 조직도 확인본)', () => {
  const j = JSON.parse(readFileSync(new URL('../manual/seoul-sp-directory.json', import.meta.url), 'utf8'));
  const names = j.cats.flatMap((c) => [...c.items, ...(c.sub ? c.sub.items : [])]).map((e) => e.n);
  for (const n of ['서울특별시청', '여성가족실', '여성가족실 저출생담당관', '서울특별시 서울도서관', '서울특별시 강남구청']) assert.ok(names.includes(n), n);
  assert.ok(j.meta.total >= 290 && /org\.seoul|확인본/.test(j.meta.basis));
});

test('나만의 AI 를 눌러도 왼쪽 메뉴 전체가 접히지 않는다(하위 메뉴만 펼침·접힘)', () => {
  const html = readFileSync(new URL('../desktop.html', import.meta.url), 'utf8');
  assert.match(html, /if \(e\.target\.closest\('#tab-btn-mypar,\.nw-sub-tg'\)\) return;/);
});

test('메뉴 묶음 머리글은 눌러도 검은 테두리가 생기지 않는다', () => {
  const css = readFileSync(new URL('../naviweb-theme.css', import.meta.url), 'utf8');
  assert.match(css, /\.nw-grp-h:focus,\.nw-grp-h:focus-visible\{outline:none/);
});

test('메뉴 묶음을 접어도 활성 항목 때문에 다시 펼쳐지지 않고, 사용법은 학사모 아이콘', () => {
  const r = readFileSync(new URL('../naviweb-rail.js', import.meta.url), 'utf8');
  assert.match(r, /a === lastA\) return; lastA = a;/);
  assert.match(r, /setIcon\(byId\('guide'\), 'school'\)/);
});

test('도움말과 소개의 서브 메뉴는 선택돼도 파란 배경이 없다', () => {
  const css = readFileSync(new URL('../naviweb-theme.css', import.meta.url), 'utf8');
  assert.match(css, /\.nw-grp-list \.nav-btn\.active\{background:transparent\}/);
});

test('홈 단추는 메뉴의 첫 항목으로 합쳐지고 맨 위 빈 줄은 없다', () => {
  const r = readFileSync(new URL('../naviweb-rail.js', import.meta.url), 'utf8');
  assert.match(r, /main\.insertBefore\(lg, main\.firstChild\)/);
  const css = readFileSync(new URL('../naviweb-theme.css', import.meta.url), 'utf8');
  assert.match(css, /body \.side-nav \.side-brand\{display:none\}/);
});

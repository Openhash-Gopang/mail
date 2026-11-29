import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const R = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('나비 길잡이: 하위 메뉴가 없고 내 위치(조준점) 아이콘의 단일 항목이다', () => {
  const h = R('desktop.html');
  const btn = /<button id="tab-btn-guidenav"[\s\S]*?<\/button>/.exec(h)[0];
  assert.ok(btn.includes('onclick="_guideTabOpen()"'));
  assert.ok(btn.includes('<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="3" fill="currentColor" stroke="none"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>'), '내 위치 아이콘');
  assert.ok(!btn.includes('M4 22V3'), '깃발 아이콘은 없음');
  assert.match(btn, /태스크<span class="unread-badge"/, '메뉴 이름은 태스크');
  assert.ok(h.includes('.side-nav #tab-btn-guidenav svg{width:32px;height:32px;stroke-width:1.75}'), '아이콘은 나비 로고 크기');
  assert.ok(h.includes('@media (min-width:961px){.side-nav #tab-btn-guidenav{margin-top:1cm;padding-left:16px;gap:8px}}'), '1cm 아래, 로고와 가로 중심 일치');
  for (const id of ['nav-group-guide', 'nav-sub-guide', 'nav-toggle-guide', 'tab-btn-gprog', 'tab-btn-gdone', 'tab-btn-case']) assert.ok(!h.includes('id="' + id + '"'), id + ' 은(는) 없어야 함');
  assert.ok(!/_navToggleGuide|_caseLast|_guideNavOpen/.test(h));
});

test('과제 화면의 탭은 과제·메일·서류 한 층이다. 진행 상태·역할은 탭이 아니라 걸러 보기다', () => {
  const h = R('desktop.html'), c = R('case-ui.js'), hub = R('hub.js'), th = R('task-home.js');
  assert.match(hub, /\[\['tasks', '과제'\], \['mail', '메일'\], \['docs', '서류'\]\]/);
  for (const n of ['tasks', 'mail', 'docs']) assert.ok(h.includes('data-hub="' + n + '"'), n);
  assert.ok(!h.includes('_GTABS') && !h.includes('gt-bar') && !c.includes('fillSolo'));
  for (const w of ['진행 중', '개시 전', '보류', '완료', '맡은 일', '맡긴 일', '자체 진행', '메일 캠페인']) assert.ok(th.includes(w), w);
});

test('사용법 위쪽 탭: 소개 영상 · 사용자 매뉴얼 · 10만 나비웹 전문가 · 질문과 답변(강의 탭은 없다)', () => {
  const g = R('guide.js');
  const names = ['소개 영상', '사용자 매뉴얼', '10만 나비웹 전문가', '질문과 답변'].map((n) => g.indexOf("'" + n + "'"));
  assert.ok(names[0] > 0 && names[0] < names[1] && names[1] < names[2] && names[2] < names[3], '탭 순서');
  assert.ok(!g.includes('사용법 강의') && !g.includes("'course'"), '강의 탭 삭제');
  assert.match(g, /fetch\('manual\/hondi_interactive_manual\.html', \{[^}]*cache: 'no-cache'/);
  assert.match(g, /attachShadow\(\{ mode: 'open' \}\)/);
  assert.ok(!/createElement\('iframe'\)/.test(g), 'iframe 없이 직접 붙인다');
  assert.match(g, /attachChat\(el\)/);
  assert.match(g, /ManualChat\.mount\(S\.mc, \{ getChapter/);
  assert.match(R('desktop.html'), /\.gd-manual\{/);
  assert.ok(R('manual/hondi_interactive_manual.html').includes('var CHAPTERS'));
  assert.match(R('manual/hondi_interactive_manual.html'), /current: function \(\) \{ var i = -1;/);
});

test('나비 지식 온도: 36.5에서 시작, 초급 60 · 중급 80 · 고급 100 구간(매뉴얼 진행률만), 95° 이상 CNS', async () => {
  const G = (await import('../guide.js')).default;
  const T = G._pure.naviTemp;
  assert.equal(T(null), 36.5);
  assert.equal(T([1, 0, 0]), 60);
  assert.equal(T([1, 1, 0]), 80);
  assert.equal(T([1, 1, 1]), 100);
  assert.equal(T([1, 1, 0.75]), 95);
  assert.ok(T([1, 1, 0.7]) < G._pure.CNS_AT && T([1, 1, 0.75]) >= G._pure.CNS_AT);
  assert.match(R('manual/hondi_interactive_manual.html'), /function naviTemp\(\)/);
  assert.match(R('guide.js'), /data-act="cns"/);
});

test('사용법: Openhash·Navi Pro 탭은 없고, 소개 영상·전문가 탭은 desktop.html 의 패널을 함께 보여 준다', async () => {
  const g = R('guide.js'), h = R('desktop.html');
  assert.ok(!/renderOpenhash|renderNaviPro|PRO_SITES|'openhash'|'navipro'/.test(g));
  assert.match(g, /var EMBED = \{ videos: 'tab-youtube', experts: 'tab-expert100k' \};/);
  for (const id of ['tab-youtube', 'tab-expert100k']) assert.equal(h.split('id="' + id + '"').length, 2, id + ' 는 하나뿐');
  assert.ok(h.indexOf('id="tab-guide"') < h.indexOf('id="tab-expert100k"') && h.indexOf('id="tab-guide"') < h.indexOf('id="tab-youtube"'), '탭 줄이 내용 위');
  assert.ok(h.includes("if (back.id === 'tab-guide' && window.GuideUI) GuideUI.show();"));
  for (const id of ['tab-btn-youtube', 'tab-btn-expert100k']) assert.ok(!h.includes(id), '왼쪽 메뉴에서 뺐다: ' + id);
  assert.ok(h.includes("if (name === 'youtube' || name === 'expert100k')") || h.includes("else if (name === 'youtube' || name === 'expert100k')"), '옛 주소·호출은 사용법 탭으로');
  assert.match(h, /const _OLD_HASH = \[[^\]]*'youtube', 'expert100k'\]/);
  // 가짜 문서에서 탭을 오가며 켜지는 패널을 확인한다
  const mk = (on) => { const set = new Set(on ? ['active'] : []); return { classList: { contains: (c) => set.has(c), toggle: (c, v) => (v ? set.add(c) : set.delete(c)) }, set, innerHTML: '', addEventListener(t, f) { this.click = f; }, appendChild() {} }; };
  const els = { 'tab-guide': mk(true), 'tab-youtube': mk(false), 'tab-expert100k': mk(false) };
  const calls = [];
  const win = { _ytRender: () => calls.push('yt'), _exSwitch: (k) => calls.push('ex:' + k), _subGet: () => '' };
  new Function('window', 'document', 'localStorage', 'module', 'fetch', g)(win, { getElementById: (i) => els[i] || null, createElement: () => ({ querySelector: () => null, addEventListener() {} }) }, { getItem: () => null }, undefined, () => new Promise(() => {}));
  const S = win.GuideUI._state;
  assert.equal(S.mode, 'videos', '처음 열리는 탭은 첫 번째인 소개 영상');
  win.GuideUI.setMode('experts'); assert.equal(S.mode, 'experts');
  const on = () => ['tab-youtube', 'tab-expert100k'].filter((i) => els[i].set.has('active'));
  const pick = (m) => els['tab-guide'].click({ target: { closest: () => ({ getAttribute: (a) => (a === 'data-act' ? 'mode' : m) }) } });
  S.mode = 'videos'; win.GuideUI.show();
  assert.deepEqual(on(), ['tab-youtube']);
  pick('experts');
  assert.deepEqual(on(), ['tab-expert100k']);
  assert.ok(els['tab-guide'].set.has('gd-embed') && els['tab-guide'].innerHTML.includes('10만 나비웹 전문가'));
  assert.deepEqual(calls, ['yt', 'ex:overview']);
  pick('openhash');   // 없어진 탭 이름은 첫 탭으로
  assert.equal(S.mode, 'videos');
  pick('manual');
  assert.deepEqual(on(), []);   // 매뉴얼 탭에서는 함께 켠 패널이 꺼진다
});

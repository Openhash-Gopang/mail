// 나비에게 지시하세요(2026-12-12) — 안내 페이지와 그 연결(왼쪽 메뉴·입력창 아래 칩·첫 방문 팝업)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const r = (f) => readFileSync(f, 'utf8');

test('안내 페이지: 여섯 섹션, Pretendard, 단색(색 지정 없음), 레일·상단 막대 없음', () => {
  const h = r('manual/naviweb-guide.html');
  assert.equal((h.match(/<section class="sec"/g) || []).length, 6);
  for (let i = 1; i <= 6; i++) assert.match(h, new RegExp('<h2>섹션 ' + i + ' · '), '섹션 ' + i);
  assert.match(h, /pretendard/i);
  assert.ok(!/class="rail"|class="top"/.test(h));
  assert.ok(!/#[0-9a-f]{6}\b/i.test(h.replace(/data:image\/png;base64,[A-Za-z0-9+/=]+/g, '')), '여섯 자리 색 코드가 없다');
  assert.match(h, /AI 비서입니다\./);
});

test('연결: 메뉴·칩·팝업이 모두 _naviGuideOpen 을 부른다', () => {
  const rail = r('naviweb-rail.js'), desk = r('desktop.html'), pop = r('welcome-popup.js');
  assert.match(rail, /window\._naviGuideOpen = function/);
  assert.match(rail, /mk\('naviguide', '나비에게 지시하세요', 'cmd', '_naviGuideOpen\(\)'\)/);
  assert.match(rail, /manual\/naviweb-guide\.html\?emb=1/);
  assert.match(desk, /id="cmp-navi-guide-btn"[^>]*onclick="_naviGuideOpen\(\)"/);
  assert.match(pop, />나비에게 지시하세요<\/button>를 읽어보세요/);
  assert.match(pop, /_naviGuideOpen/);
  assert.equal((desk.match(/id="cmp-navi-guide-btn"/g) || []).length, 1);
});

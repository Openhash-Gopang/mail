// 나비에게 지시하세요(2026-12-12) — 안내 페이지와 그 연결(왼쪽 메뉴·입력창 아래 칩·첫 방문 팝업)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const r = (f) => readFileSync(f, 'utf8');

test('안내 페이지: 여섯 섹션, Pretendard, 단색(색 지정 없음), 레일·상단 막대 없음', () => {
  const h = r('manual/naviweb-guide.html');
  assert.equal((h.match(/<section class="sec"/g) || []).length, 7);
  for (let i = 1; i <= 6; i++) assert.match(h, new RegExp('<h2>섹션 ' + i + ' · '), '섹션 ' + i);
  assert.match(h, /<h2>섹션 7: 의사와 나비가 시종 함께 합니다\.<\/h2>/);
  assert.equal((h.match(/class="scn"/g) || []).length, 8, '섹션 7 은 그림이 둘(지금의 진료 / 나비와 함께)');
  assert.match(h, /pretendard/i);
  assert.ok(!/class="rail"|class="top"/.test(h));
  const cols = h.replace(/data:image\/png;base64,[A-Za-z0-9+/=]+/g, '').match(/#[0-9a-f]{6}\b/gi) || [];
  assert.ok(cols.every((c) => c.slice(1, 3) === c.slice(3, 5) && c.slice(3, 5) === c.slice(5, 7)), '색은 회색조(검정·흰색·회색)만 쓴다: ' + cols.filter((c) => !(c.slice(1, 3) === c.slice(3, 5) && c.slice(3, 5) === c.slice(5, 7))).join(','));
  assert.match(h, /AI 비서입니다\./);
  assert.match(h, /이 사건을 소송한다면, 수년 뒤의 대법원 판결문을 예상 정확도 98%로 작성해 줘\. 특히, 예상 판결문에 인용된 법률과 법리\(法理\)를 쉽게 설명해 줘\./);
  assert.match(h, /섹션 7[^]*?나비와 함께하는 의사는 환자의 출생부터 현재까지 복용한 모든 약물, 모든 검사 결과, 모든 신체 증상, 모든 가족력을 종합적으로 분석하고 판단합니다/);
});

test('연결: 메뉴·칩·팝업이 모두 _naviGuideOpen 을 부른다', () => {
  const rail = r('naviweb-rail.js'), desk = r('desktop.html'), pop = r('welcome-popup.js');
  assert.match(rail, /window\._naviGuideOpen = function/);
  assert.match(rail, /mk\('naviguide', '나비에게 지시하세요', 'cmd', '_naviGuideOpen\(\)'\)/);
  assert.match(rail, /manual\/naviweb-guide\.html\?emb=1/);
  assert.ok(!/cmp-navi-guide/.test(desk), '입력창 아래 칩은 삭제(2026-12-12): 나비 위 "나비란?" 버튼이 대신한다');
  assert.match(pop, />나비에게 지시하세요<\/button>를 읽어보세요/);
  assert.match(pop, /_naviGuideOpen/);
});

test("'나비란?' 버튼: 나비 착지 스크립트에서 만들고, 앉으면 반짝이며 나타나 안내 페이지를 연다", () => {
  const js = r('butterfly-landing.js'), desk = r('desktop.html');
  assert.match(js, /id = 'nb-what'/);
  assert.match(js, />?나비란\?/);
  assert.match(js, /el \/ TOTAL >= 0\.985\) land\(\)/);
  assert.ok(!/sparkle|nb-sp/.test(js), '별(반짝임) 효과는 제거(2026-12-12)');
  assert.match(js, /width:84px;height:34px/);
  assert.match(js, /점점 커진다/);
  assert.match(js, /font-family:Pretendard,[^;]*;font-size:14px;font-weight:400;line-height:1;/, '글자: Pretendard, 왼쪽 메뉴와 같은 14px, 보통 굵기');
  assert.match(js, /inset 0 -3px 4px -1px rgba\(66,133,244/, '음영으로 약간의 입체감');
  assert.match(js, /M9 5v2h6\.59L4 18\.59/, '우측 상단 배지는 45도 화살표');
  assert.match(js, /window\._naviGuideOpen\(\)/);
  assert.match(js, /prefers-reduced-motion:reduce\)\{#nb-what/);
  assert.match(desk, /butterfly-landing\.js\?v=\d+/);
});

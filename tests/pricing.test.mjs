import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const d = readFileSync(new URL('../desktop.html', import.meta.url), 'utf8');
const p = readFileSync(new URL('../pricing.html', import.meta.url), 'utf8');
test('요금제 — 좌측 메뉴와 상단 바에 동시에 있다', () => {
  assert.match(d, /id="tab-btn-pricing"[^>]*onclick="_switchTab\('pricing'\)"/);
  assert.ok(!d.includes('id="pricing-btn"'), '위쪽 바의 단추는 없앴다');
  assert.match(d, /id="tab-pricing" class="tab-panel"/);
  assert.match(d, /pricing\.html\?embed=mail/);
});
test('플랜 — 정가 10·100·200달러(할인 없음), 환율·예상 입금액 계산', () => {
  assert.match(p, /PRICE=\{p10:10,p100:100,p200:200\}/);
  assert.doesNotMatch(p, /BETA_END|PRICE_LIST_USD|DISCOUNT|data-beta|할인/);
  assert.doesNotMatch(d, /gdc-pl-beta|베타 할인/);
  assert.match(p, /data-b="rate"/);
  assert.match(p, /data-b="krw"/);
  assert.match(p, /Math\.ceil\(PRICE\[t\]\*window\._rate\)/);
});
test('가격 기준 — 플랜 원가의 2배, GDC 충전 2.5배가 화면·안내 창·설명서에 같다', () => {
  const m = readFileSync(new URL('../manual.html', import.meta.url), 'utf8');
  assert.match(p, /플랜은 AI 사용 원가의 2배/); assert.match(p, /GDC 충전은 원가의 2\.5배/);
  assert.match(d, /플랜 2배/); assert.match(d, /GDC 충전 2\.5배/);
  assert.match(m, /AI 사용 원가의 2배\(부가세 별도\), GDC 충전은 2\.5배/);
  assert.doesNotMatch(p + d + m, /월 포함 사용량 (5,000|50,000|100,000)원|120,000 ?GDC/);
});
test('GDC 충전 선택 — 금액을 적고, 등록한 실명을 확인한 뒤 계좌를 안내한다(서버에 입금 요청을 만들지 않는다)', () => {
  assert.match(p, /data-pick="gdc"/); assert.match(p, /id="gdc-amt"/);
  const f = p.slice(p.indexOf('function confirmGdc'), p.indexOf("$('gdc-amt').oninput"));
  assert.match(f, /\/friends\/settings/); assert.match(f, /action:'get'/); assert.match(f, /rn\.length<2/);
  assert.doesNotMatch(f, /plan-request/);
});
test('요금제 — 제목 없음, Pretendard, 지정 계좌', () => {
  assert.doesNotMatch(p, /<h1/);
  assert.match(p, /Pretendard/);
  assert.match(p, /415-092028-04-011/);
});
test('요금제 — 베타 테스트 보상 안내와 제안 화면 이동 버튼', () => {
  assert.match(p, /베타 테스트 안내/);
  assert.match(p, /100,000 GDC/);
  assert.match(p, /_switchTab\('feedback'\)/);
});
test('플랜 — 무료·$10·$100·$200 네 가지, 내부 10원·5시간 값은 화면에 없다', () => {
  assert.match(p, /id="plan-free"/);
  for (const id of ['plan-p10', 'plan-p100', 'plan-p200']) assert.match(p, new RegExp('id="' + id + '"'));
  assert.match(p, /\$10<small>/); assert.match(p, /\$100<small>/); assert.match(p, /가상 판결/);
  assert.match(p, /현재 플랜/);
  assert.doesNotMatch(p, /\$20<small>|5시간/);
});
test('플랜 — 추가 사용량(종량제): 켜기·월 한도 입력, 서버 /auth/extra-usage', () => {
  assert.match(p, /id="extra-sec"/); assert.match(p, /id="x-on"/); assert.match(p, /id="x-lim"/);
  assert.match(p, /\/auth\/extra-usage/); assert.match(p, /월 한도/);
});

test('부가세 별도·환불·유효기간·사업자 정보·발행 요청 양식이 안내된다', async () => {
  const { readFileSync } = await import('node:fs');
  const h = readFileSync(new URL('../pricing.html', import.meta.url), 'utf8');
  for (const w of ['부가세', '환불 규칙', '최장 3년', '선입선출', '368-88-02993', '발행 요청하기', '/biz/receipt-request']) assert.ok(h.includes(w), w + ' 안내 누락');
  assert.ok(!/혼디/.test(h), '"혼디" 표기 금지');
});

test('요금제 — 카드 안 버튼 없이 카드는 고르기만, 입금 요청은 「확정」에서만 만든다', () => {
  assert.doesNotMatch(p, /입금 안내 보기|무료 플랜으로 (사용|시작)하기|pick-free|pay-go/);
  for (const id of ['p10', 'p100', 'p200']) {
    assert.match(p, new RegExp('class="card pc pick" id="plan-' + id + '" data-tier="' + id + '" role="button" tabindex="0"'));
    assert.match(p, new RegExp('data-pick="' + id + '"'));
  }
  assert.match(p, /id="pay-confirm"/);
  assert.equal(p.split('/biz/plan-request').length, 2, '요청을 만드는 곳은 하나');
  assert.ok(p.indexOf('/biz/plan-request') > p.indexOf("$('pay-confirm').onclick"));
  assert.match(p, /card\.onclick=go;card\.onkeydown=/);
});

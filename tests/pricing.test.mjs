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
test('플랜 — 최고 플랜 정가 200달러, 베타 90% 할인으로 20달러(12월 말), 환율·입금액 표시', () => {
  assert.match(p, /PRICE_LIST_USD=200,DISCOUNT=\.9/);
  assert.match(p, /BETA_END='2026-12-31'/);
  assert.match(p, /data-b="rate"/);
  assert.match(p, /data-b="krw"/);
  assert.match(p, /Math\.ceil\(window\._usd\*r\.rate\)/);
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
  assert.match(p, /\$20/); assert.doesNotMatch(p, /10원|5시간/);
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

test('요금제 — 플랜 버튼 없이, 유료 카드를 누르면 입금 요청을 만든다(자동 입금 확인에 필요)', () => {
  assert.doesNotMatch(p, /입금 안내 보기|무료 플랜으로 (사용|시작)하기|pick-free|pay-go/);
  for (const id of ['p10', 'p100', 'p200']) assert.match(p, new RegExp('class="card pc pick" id="plan-' + id + '" data-tier="' + id + '" role="button" tabindex="0"'));
  assert.match(p, /\/biz\/plan-request/);
  assert.match(p, /card\.onclick=go;card\.onkeydown=/);
});

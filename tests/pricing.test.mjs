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
test('플랜 — 정가 50·100·200달러에 5·10·20% 할인, 메신저 무료, 환율·예상 입금액 계산', () => {
  assert.match(p, /PRICE=\{p50:47\.5,p100:90,p200:160\},LIST=\{p1:1,p50:50,p100:100,p200:200\}/);
  for (const w of ['<s>$50</s>', '5% 할인', '<s>$100</s>', '10% 할인', '<s>$200</s>', '20% 할인']) assert.ok(p.includes(w) && d.includes(w.replace(/<span.*$/, '')), w);
  assert.match(p, /data-b="rate"/);
  assert.match(p, /data-b="krw"/);
  assert.match(p, /Math\.ceil\(PRICE\[t\]\*window\._rate\)/);
});
test('가격 기준 — 자유 충전은 원가의 2.2배, 옛 2.5배·$10·무료 한도 표기가 화면·안내 창·설명서에 없다', () => {
  const m = readFileSync(new URL('../manual.html', import.meta.url), 'utf8');
  for (const [name, x] of [['pricing', p], ['desktop', d], ['manual', m]]) assert.match(x, /2\.2배/, name);
  assert.doesNotMatch(p + d + m, /2\.5배|가입 무료 한도|1,000원 또는 30일/);
  assert.doesNotMatch(p + m, /\$10(?![0-9])/);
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
test('플랜 — 메신저는 무료, Openhash+저장은 준비 중이라 고를 수 없다, 무료 대화는 Openhash 미적용', () => {
  for (const id of ['plan-gdc', 'plan-p1', 'plan-p50', 'plan-p100', 'plan-p200']) assert.match(p, new RegExp('id="' + id + '"'));
  assert.doesNotMatch(p, /id="plan-free"|id="plan-p10"|무료 이용 기간|free_ends_at/);
  assert.match(p, /가상 판결/); assert.match(p, /현재 플랜|이용 중/);
  const free = p.slice(p.indexOf('id="plan-msg"'), p.indexOf('</section>', p.indexOf('id="plan-msg"')));
  for (const w of ['<h2>무료</h2>', '메신저 무료 + 가입 축하 1,000 GDC', '광고 없이', 'AI에도 사용 가능, 다 쓰면 충전', '2.2배']) assert.ok(free.includes(w), w);
  assert.doesNotMatch(free, /card pc pick|data-tier/, '무료는 고르는 플랜이 아니다');
  const note = p.slice(p.indexOf('id="msg-free"'), p.indexOf('<div class="pl">'));
  for (const w of ['무료 대화에는 Openhash를 적용하지 않습니다', '정상으로 마치면']) assert.ok(note.includes(w), w);
  const soon = p.slice(p.indexOf('id="plan-p1"'), p.indexOf('id="plan-p50"'));
  for (const w of ['준비 중', '1GB·월', '신청을 받지 않습니다']) assert.ok(soon.includes(w), w);
  assert.doesNotMatch(p, /class="card pc pick" id="plan-p1"|data-pick="p1"/);
  assert.doesNotMatch(p, /메신저 플랜|메신저<b>\$1/);
  assert.doesNotMatch(free + note + soon, /위변조(를)? (불가|차단|방지)/, '구현보다 크게 말하지 않는다');
});
test('플랜 — 남은 사용량은 이월, 다 쓰면 GDC 에서 바로 차감: 잔액 상자를 보여 주고 추가 사용량 설정은 없다', () => {
  assert.match(p, /id="bal-sec"/); assert.match(p, /id="x-left"/); assert.match(p, /최장 3년<\/b>까지 이월/); assert.doesNotMatch(p, /만료 없이|일할/);
  assert.match(p, /이월된 이전 입금분을 포함해/); assert.match(p, /id="x-refund"/); assert.match(p, /id="x-exp"/); assert.match(p, /요금 ÷ 2\.2/); assert.match(p, /GDC에서 바로 차감/);
  assert.doesNotMatch(p, /추가 사용량|extra-usage|extra-sec|id="x-on"|id="x-lim"|showExtra|다시 채워/);
});

test('부가세 별도·환불·유효기간·사업자 정보·발행 요청 양식이 안내된다', async () => {
  const { readFileSync } = await import('node:fs');
  const h = readFileSync(new URL('../pricing.html', import.meta.url), 'utf8');
  for (const w of ['부가세', '환불 규칙', '최장 3년', '선입선출', '368-88-02993', '발행 요청하기', '/biz/receipt-request']) assert.ok(h.includes(w), w + ' 안내 누락');
  assert.ok(!/혼디/.test(h), '"혼디" 표기 금지');
});

test('요금제 — 카드 안 버튼 없이 카드는 고르기만, 입금 요청은 「확정」에서만 만든다', () => {
  assert.doesNotMatch(p, /입금 안내 보기|무료 플랜으로 (사용|시작)하기|pick-free|pay-go/);
  for (const id of ['gdc', 'p50', 'p100', 'p200']) {
    assert.match(p, new RegExp('class="card pc pick" id="plan-' + id + '" data-tier="' + id + '" role="button" tabindex="0"'));
    assert.match(p, new RegExp('data-pick="' + id + '"'));
  }
  assert.match(p, /id="pay-confirm"/);
  assert.equal(p.split('/biz/plan-request').length, 2, '요청을 만드는 곳은 하나');
  assert.ok(p.indexOf('/biz/plan-request') > p.indexOf("$('pay-confirm').onclick"));
  assert.match(p, /card\.onclick=go;card\.onkeydown=/);
});

test('둘러보기는 로그인 없이, 서버를 부르는 단추는 로그인 요청 팝업', () => {
  assert.match(p, /k-service-auth-client\.js\?v=20261130a/);
  assert.match(p, /function needLogin\(\)[^\n]*NaviLoginPopup\('LOGIN_REQUIRED'\)/);
  assert.match(p, /\$\('pay-confirm'\)\.onclick=function\(\)\{[^\n]*\n? if\(!t\)\{needLogin\(\);return\}/);
});

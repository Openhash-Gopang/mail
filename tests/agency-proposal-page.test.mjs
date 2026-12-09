import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const page = readFileSync(new URL('../agency-proposal.html', import.meta.url), 'utf8');
const aigov = readFileSync(new URL('../manual/naviweb-aigov.html', import.meta.url), 'utf8');
test('갱신 제안 페이지는 naviweb.kr 에서 열려 데스크톱의 로그인을 그대로 쓴다', () => {
  assert.ok(page.includes('https://naviweb.kr/auth/k-service-auth-client.js'));
  assert.ok(page.includes('KAuth.hasValidLogin') && page.includes('/agency-proposals/submit') && page.includes('/agency-proposals/list'));
  assert.ok(page.includes('https://hondi.net/assets/agency-codes.json'));   // 같은 출처에 없는 자료는 절대 주소로
  for (const k of ['작성자', '제출일', '검토일', '갱신일', 'type="file"', '경고문 v1.0']) assert.ok(page.includes(k), k);
});
test('AI 정부 상세의 갱신 제안 단추는 같은 출처의 페이지를 연다(다른 출처로 보내 로그인을 다시 묻지 않는다)', () => {
  assert.ok(aigov.includes("data-propose") && aigov.includes("window.open('/agency-proposal.html?code="));
  assert.ok(!aigov.includes('hondi.net/pages/agency-proposal'));
});

/**
 * tests/doc-personal.test.mjs — 서류 종류별 전문가 페르소나 호출·PDV 개인정보 기입 (2026-12-02)
 * 실행: node --test tests/doc-personal.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const D = require('../doc-personal.js');
const html = readFileSync(new URL('../desktop.html', import.meta.url), 'utf8');

test('서류 종류 → 전문가: 특허 변리사, 법률 변호사, 세무·회계(하나로 통합), 감정평가 감정평가사', () => {
  assert.equal(D.expertFor('ip').name, '변리사');
  assert.equal(D.expertFor('patent-attorney-spec').name, '변리사');
  assert.equal(D.expertFor('law').name, '변호사');
  assert.equal(D.expertFor('lawyer-complaint').name, '변호사');
  assert.equal(D.expertFor('judicial-scrivener').name, '법무사');
  assert.equal(D.expertFor('tax').name, '세무·회계');
  assert.equal(D.expertFor('appraiser').name, '감정평가사');
  assert.equal(D.expertFor('tax').sp, 'SP_tax-accounting');
  assert.equal(D.expertFor('school-docs'), null);
  assert.equal(D.expertFor(''), null);
});

test('페르소나 머리말은 가상값 금지·PDV 기입·주민번호 금지를 담는다', () => {
  const t = D.personaPreface(D.expertFor('ip'), '특허 명세서');
  assert.match(t, /변리사/); assert.match(t, /만들어 넣지 않는다/); assert.match(t, /PDV/); assert.match(t, /주민등록번호/);
  assert.equal(D.personaPreface(null, 'x'), '');
});

test('PDV 값은 허용 키만, 주민번호·카드번호 모양은 버린다', () => {
  const v = D.pdvValues({ name: ' 홍 길동 ', address: '제주시 한림읍', phone: '010-1111-2222', email: 'a@b.c', rrn: '900101-1234567', x: 'y' });
  assert.deepEqual(Object.keys(v), ['name', 'address', 'phone', 'email']);
  assert.equal(v.name, '홍 길동');
  assert.deepEqual(D.pdvValues({ name: '900101-1234567', phone: '1234-5678-9012-3456' }), {});
  assert.equal(D.pdvDoneText([]), '');
  assert.match(D.pdvDoneText(['이름', '주소']), /나만의 AI 비서/);
});

test('desktop.html: 전문가 알림·PDV 요청을 처리하고 대화창 SP 를 전문가로 부른다', () => {
  assert.match(html, /doc-personal\.js/);
  assert.match(html, /d\.type === 'navi-doc-expert'/);
  assert.match(html, /d\.type === 'navi-doc-pdv-request'/);
  assert.match(html, /type: 'navi-doc-pdv', ok: !perr, values: vals/);
  assert.match(html, /d\.type === 'navi-doc-pdv-done'/);
  assert.match(html, /DocPersonal\.personaPreface\(_ex, _docHost\.title\)/);
});

test('desktop.html: 전문가가 정해지면 대화창 SP 키가 전문가별로 달라진다', () => {
  assert.match(html, /const key = 'inline:doc:' \+ _docHost\.id \+ \(_docHost\.expert \? ':' \+ _docHost\.expert\.sp : ''\)/);
});

test('건강 정보(혈액형·신장·체중)도 PDV 값으로 허용한다', () => {
  assert.ok(['blood', 'height', 'weight'].every((k) => D.PDV_KEYS.includes(k)));
  assert.deepEqual(D.pdvValues({ blood: 'AB+', height: '172.5', weight: '68' }), { blood: 'AB+', height: '172.5', weight: '68' });
});
test('프로필 화면에 건강 정보 입력 칸이 있다', () => {
  const html = readFileSync(new URL('../desktop.html', import.meta.url), 'utf8');
  for (const k of ['blood', 'height', 'weight']) assert.ok(html.includes("{ k: '" + k + "', lbl:"), k);
});

test('서류에 직접 적은 값은 금고에 없을 때만 기록하고 대화창에 알린다(navi-doc-pdv-save)', () => {
  const html = readFileSync(new URL('../desktop.html', import.meta.url), 'utf8');
  const i = html.indexOf("d.type === 'navi-doc-pdv-save'");
  assert.ok(i > 0);
  const blk = html.slice(i, i + 1600);
  assert.match(blk, /DocPersonal\.PDV_KEYS\.includes\(key\)/);
  assert.match(blk, /profile_get[\s\S]*덮어쓰지 않는다/);
  assert.match(blk, /profile_put/);
  assert.match(blk, /내 데이터 금고\(PDV\)에 기록했습니다/);
});

test('siteFor: 전문가 id 로 양식함 분야(서류 사이트)를 정한다', async () => {
  const m = (await import('../doc-personal.js')).default || (await import('../doc-personal.js'));
  const f = (m.siteFor || (m.default && m.default.siteFor));
  assert.equal(f('hospital'), 'doctor'); assert.equal(f('tax-accounting'), 'tax'); assert.equal(f('tax-accountant'), 'tax');
  assert.equal(f('patent-attorney'), 'ip'); assert.equal(f('lawyer'), 'law'); assert.equal(f('school-docs'), 'school'); assert.equal(f('kgov'), 'c:행정'); assert.equal(f('jeju'), 'jeju');
  assert.equal(f(''), ''); assert.equal(f('astrologer'), '');
});

test('세무·회계 통합, 행정 분류, 분야 → pid 되돌리기', () => {
  for (const p of ['tax', 'tax-accounting', 'accountant', 'tax-accountant']) assert.equal(D.expertFor(p).label, '세무·회계 보조 AI', p);
  assert.equal(D.siteFor('kgov'), 'c:행정'); assert.equal(D.siteFor('jeju'), 'jeju');
  assert.equal(D.pidForSite('doctor'), 'hospital'); assert.equal(D.pidForSite('tax'), 'tax-accounting'); assert.equal(D.pidForSite('c:행정'), 'kgov'); assert.equal(D.pidForSite('c:반려동물'), '');
});
